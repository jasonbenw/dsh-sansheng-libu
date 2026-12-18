"""离线提取 Word 正文，或从纯文本生成独立、无外部引用的文档。"""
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


data = sys.stdin.buffer.read()
sys.stdout.buffer.write(extract(data) if sys.argv[1] == 'read' else create(data.decode('utf-8')))
