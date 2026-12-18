"""离线读取 Word、保留原格式替换文字，或从纯文本生成独立文档。"""
import re
from difflib import SequenceMatcher
from xml.parsers import expat
import io
import sys
import zipfile
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'


def extract(data):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        entries = [x for x in z.infolist() if x.filename == 'word/document.xml']
        if len(entries) != 1 or entries[0].file_size > 8_000_000 or len(z.infolist()) > 4096:
            raise ValueError()
        raw = z.read(entries[0]).decode('utf-8-sig')
        if '<!DOCTYPE' in raw or '<!ENTITY' in raw or '\x00' in raw:
            raise ValueError()
        root = ET.fromstring(raw)
    if root.tag not in ('{%s}document' % W, '{http://purl.oclc.org/ooxml/wordprocessingml/main}document'):
        raise ValueError()
    ns = root.tag.split('}')[0] + '}'
    parts = []
    for event, e in ET.iterparse(io.StringIO(raw), events=('end',)):
        if e.tag == ns+'t':
            parts.append(e.text or '')
        elif e.tag in (ns+'br', ns+'cr', ns+'p'):
            parts.append('\n')
        elif e.tag == ns+'tab':
            parts.append('\t')
    return ''.join(parts).strip().encode('utf-8')


def create(text):
    out = io.BytesIO()
    paragraphs = []
    for i, line in enumerate(text.splitlines()):
        title = i == 0 and len(line) <= 48
        style = '<w:pStyle w:val="Title"/>' if title else ''
        runs = '<w:tab/>'.join('<w:t xml:space="preserve">'+escape(t)+'</w:t>' for t in line.split('\t'))
        paragraphs.append('<w:p><w:pPr>'+style+'<w:spacing w:after="140" w:line="380" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial Unicode MS" w:eastAsia="Arial Unicode MS" w:hAnsi="Arial Unicode MS"/></w:rPr>'+runs+'</w:r></w:p>')
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>')
        def link(path, kind, target):
            z.writestr(path, f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{R}/{kind}" Target="{target}"/></Relationships>')
        link('_rels/.rels','officeDocument','word/document.xml')
        link('word/_rels/document.xml.rels','styles','styles.xml')
        z.writestr('word/styles.xml', f'<w:styles xmlns:w="{W}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Arial Unicode MS" w:hAnsi="Arial Unicode MS" w:eastAsia="Arial Unicode MS"/><w:sz w:val="24"/><w:lang w:eastAsia="zh-CN"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:color w:val="000000"/><w:sz w:val="36"/></w:rPr></w:style></w:styles>')
        z.writestr('word/document.xml', f'<w:document xmlns:w="{W}"><w:body>'+''.join(paragraphs)+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:bottom="1440" w:left="1440" w:right="1440"/></w:sectPr></w:body></w:document>')
    return out.getvalue()


def update_runs(runs, value):
    """把局部替换放回原文字片段，不改动字体、绘图及段落节点。"""
    old = ''.join(r[2] for r in runs)
    if old == value:
        return []
    if not runs:
        raise ValueError()
    left = 0
    while left < min(len(old), len(value)) and old[left] == value[left]:
        left += 1
    a, b = len(old), len(value)
    while a > left and b > left and old[a-1] == value[b-1]:
        a -= 1
        b -= 1
    changes = [(left, a, value[left:b])]
    if len(runs) > 1:
        if (a-left) * (b-left) > 2_000_000:
            raise ValueError()
        changes = [(left+i, left+j, value[left+k:left+l])
                   for op, i, j, k, l in SequenceMatcher(None, old[left:a], value[left:b], autojunk=False).get_opcodes()
                   if op != 'equal']
    offset = 0
    result = []
    for index, (start, end, text, tag) in enumerate(runs):
        stop = offset + len(text)
        new = text
        for lo, hi, insert in reversed(changes):
            if hi < offset or lo > stop:
                continue
            owns = offset <= lo < stop or (lo == len(old) and index == len(runs)-1)
            if owns or (lo < stop and hi > offset):
                new = new[:max(0, lo-offset)] + (insert if owns else '') + new[max(0, hi-offset):]
        if new != text:
            if new != new.strip(' ') and b'xml:space' not in tag:
                result.append((start-1, start-1, b' xml:space="preserve"'))
            result.append((start, end, escape(new).encode('utf-8')))
        offset = stop
    return result


def patch(data, text):
    # 只替换正文中的文字字节，其他 XML 及附件内容逐项原样保留。
    previous = extract(data).decode('utf-8')
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names = z.namelist()
        if len(names) != len(set(n.lower() for n in names)) or sum(i.file_size for i in z.infolist()) > 32_000_000:
            raise ValueError()
        for name in names:
            key = name.lower()
            if ('..' in key.split('/') or key.startswith('/') or '\\' in key or
                    any(x in key for x in ('vbaproject', 'activex/', 'embeddings/', '_xmlsignatures/', 'afchunk'))):
                raise ValueError()
            if key.endswith(('.xml', '.rels')):
                xml = z.read(name).decode('utf-8-sig')
                if any(x in xml.lower() for x in ('<!doctype', '<!entity', 'macroenabled', '\x00')):
                    raise ValueError()
                if key == 'word/settings.xml' and any(x in xml for x in ('documentProtection', 'trackRevisions')):
                    raise ValueError()
                if key.endswith('.rels'):
                    for rel in ET.fromstring(xml):
                        if rel.get('TargetMode', '').lower() == 'external' or re.match(r'^[a-zA-Z]+:|^//', rel.get('Target', '')):
                            raise ValueError()
        raw = z.read('word/document.xml')
        parser = expat.ParserCreate(namespace_separator='}')
        ns = ET.fromstring(raw).tag[1:].split('}')[0] + '}'
        parts, groups, current = [], [[]], []
        def begin(tag, attrs):
            if tag in (ns+x for x in ('ins','del','moveFrom','moveTo','instrText','fldSimple','fldChar','altChunk','sdt','vanish')):
                raise ValueError()
            if tag == ns+'t':
                pos = parser.CurrentByteIndex
                start = raw.index(b'>', pos)+1
                current.append((start, raw[pos:start]))
        def finish(tag):
            if tag == ns+'t':
                start, opening = current.pop()
                if opening.endswith(b'/>'):
                    return
                end = parser.CurrentByteIndex
                value = ET.fromstring(b'<t>'+raw[start:end]+b'</t>').text or ''
                if '\n' in value or '\t' in value:
                    raise ValueError()
                groups[-1].append((start, end, value, opening))
                parts.append(value)
            elif tag in (ns+'p', ns+'br', ns+'cr', ns+'tab'):
                parts.append('\t' if tag == ns+'tab' else '\n')
                groups.append([])
        parser.StartElementHandler = begin
        parser.EndElementHandler = finish
        parser.Parse(raw, True)
        content = ''.join(parts)
        if content.strip() != previous or not previous:
            raise ValueError()
        text = text.replace('\r\n','\n').replace('\r','\n')
        target = content[:len(content)-len(content.lstrip())]+text+content[len(content.rstrip()):]
        if re.findall(r'[\n\t]', content) != re.findall(r'[\n\t]', target):
            raise ValueError()
        edits = []
        for runs, value in zip(groups, re.split(r'[\n\t]', target)):
            edits.extend(update_runs(runs, value))
        chunks, cursor = [], 0
        for start, end, value in edits:
            chunks.extend((raw[cursor:start], value))
            cursor = end
        chunks.append(raw[cursor:])
        out = io.BytesIO()
        with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as dest:
            for name in names:
                dest.writestr(name, b''.join(chunks) if name == 'word/document.xml' else z.read(name))
    result = out.getvalue()
    if len(result) > 5_000_000 or extract(result).decode('utf-8') != text.strip():
        raise ValueError()
    return result


data = sys.stdin.buffer.read()
if sys.argv[1] == 'patch':
    with open('source.docx', 'rb') as source:
        output = patch(source.read(), data.decode('utf-8'))
else:
    output = extract(data) if sys.argv[1] == 'read' else create(data.decode('utf-8'))
sys.stdout.buffer.write(output)
