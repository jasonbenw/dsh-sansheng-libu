"""离线读取 Word、保留原格式替换文字，或从纯文本生成独立文档。"""
import re
import json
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


def rgb(value):
    if not isinstance(value,str) or not re.fullmatch('[0-9a-fA-F]{6}',value):
        raise ValueError()
    return value.upper()


def picture_xml(pic, number):
    import base64, struct, zlib
    width, height = pic['width'], pic['height']
    if not all(type(n) is int and 1 <= n <= 780 for n in (width,height)):
        raise ValueError()
    data = base64.b64decode(pic['png'], validate=True)
    # 接收插件生成的单一 RGB 数据块，重建图像，不带入外部链接与附加信息。
    header = struct.pack('>IIBBBBB',width,height,8,2,0,0,0)
    if data[12:29]!=b'IHDR'+header or data[37:41]!=b'IDAT' or len(data)>300000:
        raise ValueError()
    length = int.from_bytes(data[33:37],'big')
    expected = height*(width*3+1)
    dec=zlib.decompressobj()
    raw=dec.decompress(data[41:41+length],expected+1)
    if len(raw)!=expected or not dec.eof or any(raw[::width*3+1]):
        raise ValueError()
    def chunk(tag,v):
        return struct.pack('>I',len(v))+tag+v+struct.pack('>I',zlib.crc32(tag+v))
    png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',header)+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')
    cx=int(5700000*max(.1,min(1,pic['ratio']*1.28)))
    cy=int(cx*height/width)
    if cy>5500000:
        cx,cy=int(cx*5500000/cy),5500000
    size=f'cx="{cx}" cy="{cy}"'
    xml=f"""<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing>
    <wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="{R}">
    <wp:extent {size}/><wp:docPr id="{number}" name="插图{number}"/>
    <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>
    <pic:nvPicPr><pic:cNvPr id="{number}" name="插图{number}"/><pic:cNvPicPr/></pic:nvPicPr>
    <pic:blipFill><a:blip r:embed="rId{number}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
    <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext {size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
    </pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>"""
    return xml,png



def table_xml(table, lines):
    """只接受有限的网格坐标，文字取自已核对的正文，不接受外部 XML。"""
    width, rows = table['width'], table['rows']
    if type(width) is not int or not 1 <= width <= 64 or not isinstance(rows, list) or not 1 <= len(rows) <= 250:
        raise ValueError()
    weights = table.get('widths', [1] * width)
    if len(weights) != width or any(type(n) is not int or not 1 <= n <= 1600 for n in weights):
        raise ValueError()
    widths = [max(1, round(9000 * n / sum(weights))) for n in weights]
    heights = table.get('heights')
    if heights is not None and (not table.get('widths') or len(heights) != len(rows) or any(type(n) is not int or not 1 <= n <= 1600 for n in heights)):
        raise ValueError()
    grid = [[None] * width for _ in rows]
    for r, cells in enumerate(rows):
        for cell in cells:
            c, dx, dy = cell['col'], cell['width'], cell['height']
            if not all(type(n) is int for n in (c, dx, dy)) or c < 0 or min(dx, dy) < 1 or c + dx > width or r + dy > len(rows):
                raise ValueError()
            for y in range(r, r + dy):
                for x in range(c, c + dx):
                    if grid[y][x] is not None:
                        raise ValueError()
                    grid[y][x] = (r, c, dx, dy)
    style = 'nil' if table.get('borderless') is True else 'single'
    edges = ''.join(f'<w:{k} w:val="{style}" w:sz="6" w:color="333333"/>' for k in ('top','left','bottom','right','insideH','insideV'))
    sizes = ''.join(f'<w:gridCol w:w="{n}"/>' for n in widths)
    xml = [f'<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>{edges}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>{sizes}</w:tblGrid>']
    head = max(1, min(len(rows)-1, max(cell[3] for cell in grid[0])))
    if table.get('continuation') is True:
        head = 0
    for r, row in enumerate(grid):
        values = lines[table['start']+r].split('\t')
        if len(values) != width:
            raise ValueError()
        repeat = '<w:tblHeader/>' if r < head else ''
        height = min(2000, round(9000 * heights[r] / sum(weights))) if heights else 600
        xml.append(f'<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="{height}" w:hRule="atLeast"/>{repeat}</w:trPr>')
        for x, cell in enumerate(row):
            y, c, dx, dy = cell
            if (x != c or r != y) and values[x]:
                raise ValueError()
            if x != c:
                continue
            size = sum(widths[c:c+dx])
            span = f'<w:gridSpan w:val="{dx}"/>' if dx > 1 else ''
            merge = ('<w:vMerge w:val="restart"/>' if r == y else '<w:vMerge/>') if dy > 1 else ''
            theme=table.get('header') if r<head else None
            shade,ink='',''
            if theme:
                shade='<w:shd w:val="clear" w:fill="'+rgb(theme['fill'])+'"/>'
                ink='<w:color w:val="'+rgb(theme['ink'])+'"/><w:b/>'
            value = escape(values[x])
            xml.append(f'<w:tc><w:tcPr><w:tcW w:w="{size}" w:type="dxa"/>{span}{merge}{shade}<w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:before="80" w:after="80"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial Unicode MS" w:eastAsia="Arial Unicode MS"/>{ink}</w:rPr><w:t xml:space="preserve">{value}</w:t></w:r></w:p></w:tc>')
        xml.append('</w:tr>')
    return ''.join(xml) + '</w:tbl>'



def paired_columns(spec, lines, blocks, feet, images):
    # 仅消费连续正文范围，列布局不能吞掉页码、表格、页脚或未列出的文字。
    ids, groups = spec['ids'], spec['groups']
    if len(groups)!=2 or any(not 1<=len(g)<=20 for g in groups) or len(ids)!=2*sum(map(len,groups)):
        raise ValueError()
    if any(type(i) is not int or not 0<=i<len(lines) for i in ids):
        raise ValueError()
    span=range(ids[0],ids[-1]+1)
    if ids!=sorted(set(ids)) or any(i in blocks or i in feet or
        re.fullmatch(r'【第 [0-9]+ 页】',lines[i]) or (i not in ids and lines[i].strip()) for i in span):
        raise ValueError()
    split=spec.get('split',50)
    if type(split)!=int or not 35<=split<=65:
        raise ValueError()
    widths=[split*90,(100-split)*90]
    cells=[]
    for side in (0,1):
        content=[]
        offset=0
        for k,g in enumerate(groups):
            if k and side in images:
                gap=spec['spacing'][side]
                before=int(max(0,min(2400,gap['before'])))
                after=int(max(0,min(2400,gap['after'])))
                content.append(images[side].replace('<w:pPr>',f'<w:pPr><w:spacing w:before="{before}" w:after="{after}"/>'))
            for j,pair in enumerate(g):
                run=pair[side]
                size=int(max(16,min(38,run['size'])))
                color=rgb(run['ink'])
                value=escape(lines[ids[offset+side*len(g)+j]])
                margin=(0 if k and side in images else 400) if not j else 100
                content.append(f'<w:p><w:pPr><w:spacing w:before="{margin}" w:after="160"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial Unicode MS"/><w:color w:val="{color}"/><w:sz w:val="{size}"/></w:rPr><w:t xml:space="preserve">{value}</w:t></w:r></w:p>')
            offset+=2*len(g)
        cells.append(f'<w:tc><w:tcPr><w:tcW w:w="{widths[side]}" w:type="dxa"/></w:tcPr>'+''.join(content)+'</w:tc>')
    for i in span:
        blocks[i]=''
    blocks[ids[0]]=f'<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="{widths[0]}"/><w:gridCol w:w="{widths[1]}"/></w:tblGrid><w:tr>'+''.join(cells)+'</w:tr></w:tbl>'


def flow_page(flow, lines, blocks, feet, selected, media):
    """编排使用原行索引和已选图片，不允许覆盖其他正文或吞掉表格。"""
    widths, lanes, ids = flow['widths'], flow['lanes'], flow['ids']
    if not 1<=len(widths)<=3 or len(lanes)!=len(widths)+1 or any(type(w)!=int or not 20<=w<=100 for w in widths) or sum(widths)!=100:
        raise ValueError()
    if not ids or len(ids)>300 or any(type(i)!=int or not 0<=i<len(lines) for i in ids) or sorted(set(ids))!=ids:
        raise ValueError()
    span=range(ids[0],ids[-1]+1)
    if any(i in feet or i in blocks or re.fullmatch(r'【第 [0-9]+ 页】',lines[i]) or (i not in ids and lines[i].strip()) for i in span):
        raise ValueError()
    refs=[ref for lane in lanes for ref in lane]
    if any(type(ref) not in (int,str) for ref in refs) or sorted(i for i in refs if type(i)==int)!=ids:
        raise ValueError()
    pictures={p['ref']:p for p in selected}
    if len(pictures)!=len(selected) or sorted(pictures)!=sorted(i for i in refs if type(i)==str):
        raise ValueError()
    def render(lane,width):
        parts=[]
        pending=''
        for j,ref in enumerate(lane):
            if type(ref)==str:
                pic=pictures[ref]
                side=pic.get('wrap','inline')
                if side not in ('left','right','inline'):
                    raise ValueError()
                wrap=side!='inline' and j+1<len(lane) and type(lane[j+1])==int
                scale=(width*90-320)/9000
                ratio=min(pic['ratio'],scale*(.32 if wrap else .77))
                drawing,png=picture_xml(dict(pic,ratio=ratio),len(media)+2)
                media.append(png)
                if not wrap:
                    parts.append(drawing)
                    continue
                # 锚点随下一段移动，文字可在图片侧边和下方连续换行。
                start=drawing.index('<w:r>')
                pending=drawing[start:drawing.index('</w:p>')]
                pending=pending.replace('<wp:inline ', '<wp:anchor distT="0" distB="63500" distL="91440" distR="91440" simplePos="0" relativeHeight="1" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="0" ')
                pending=pending.replace('<wp:extent ',f'<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:align>{side}</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent ')
                pending=pending.replace('<wp:docPr ', '<wp:wrapSquare wrapText="bothSides"/><wp:docPr ').replace('</wp:inline>', '</wp:anchor>')
                continue
            style=flow.get('styles',{}).get(str(ref),{})
            color=rgb(style.get('ink','222222'))
            size=int(max(16,min(48,style.get('size',22))))
            font={'serif':'Times New Roman','sans':'Arial'}[flow.get('font','sans')]
            east='Songti SC' if flow.get('font')=='serif' else 'Hiragino Sans GB'
            value=escape(lines[ref])
            chinese=bool(re.search(r'[一-鿿]',value))
            spacing='<w:widowControl/><w:kinsoku/><w:overflowPunct w:val="0"/><w:spacing w:after="140" w:line="340" w:lineRule="auto"/><w:jc w:val="both"/>' if chinese else '<w:spacing w:after="160"/>'
            if chinese and len(value)>100:
                size=min(size,28)
            parts.append(f'<w:p><w:pPr>{spacing}</w:pPr>{pending}<w:r><w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:eastAsia="{east}"/><w:color w:val="{color}"/><w:sz w:val="{size}"/></w:rPr><w:t xml:space="preserve">{value}</w:t></w:r></w:p>')
            pending=''
        return ''.join(parts)
    if len(widths)==1:
        content=render(lanes[0],100)
    else:
        grid=''.join(f'<w:gridCol w:w="{w*90}"/>' for w in widths)
        cells=''.join(f'<w:tc><w:tcPr><w:tcW w:w="{w*90}" w:type="dxa"/></w:tcPr>{render(lane,w) or "<w:p/>"}</w:tc>' for w,lane in zip(widths,lanes))
        content=f'<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>{grid}</w:tblGrid><w:tr>{cells}</w:tr></w:tbl>'
    for i in span:
        blocks[i]=''
    blocks[ids[0]]=content+render(lanes[-1],100)


def scan_office_parts(z):
    """为扫描重建稿声明中文换行、字体替代和现代 Word 排版，不写入环境路径或用户属性。"""
    z.writestr('word/settings.xml', f"""<w:settings xmlns:w="{W}">
      <w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/>
      <w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>
      <w:themeFontLang w:val="en-US" w:eastAsia="zh-CN"/>
    </w:settings>""")
    names=[('Songti SC','SimSun','roman'),('Hiragino Sans GB','Microsoft YaHei','swiss'),
           ('Arial Unicode MS','Microsoft YaHei','swiss'),('Arial','Liberation Sans','swiss'),
           ('Times New Roman','Liberation Serif','roman')]
    fonts=''.join(f'<w:font w:name="{name}"><w:altName w:val="{alt}"/><w:family w:val="{family}"/><w:pitch w:val="variable"/></w:font>' for name,alt,family in names)
    z.writestr('word/fontTable.xml',f'<w:fonts xmlns:w="{W}">{fonts}</w:fonts>')


def create(text, tables=None, layout=None):
    out = io.BytesIO()
    paragraphs = []
    lines = text.split('\n') if tables or layout else text.splitlines()
    blocks = {}
    until = 0
    for t in tables or []:
        start = t['start']
        if type(start) is not int or start < until or start + len(t['rows']) > len(lines):
            raise ValueError()
        blocks[start] = table_xml(t, lines)
        until = start + len(t['rows'])
        for k in range(start + 1, until):
            blocks[k] = ''
    media,drawings,titles,feet=[],{}, {},set()
    for page in layout or []:
        for n in page['foot']:
            if type(n) is not int or not 0<=n<len(lines) or n in blocks:
                raise ValueError()
            feet.add(n)
        for k,v in page.get('styles',{}).items():
            if not k.isdigit() or not 0<=int(k)<len(lines) or int(k) in feet or int(k) in blocks:
                raise ValueError()
            titles[int(k)]=dict(v,body=True)
        columns=page.get('columns')
        images={}
        selected=page.get('pictures',[])
        if page.get('picture'):
            selected=[dict(page['picture'],at=page['at'])]
        if len(selected)>8:
            raise ValueError()
        if page.get('flow'):
            flow_page(page['flow'],lines,blocks,feet,selected,media)
            if page.get('heading'):
                titles[page['first']]=page['heading']
            continue
        for pic in selected:
            pos=pic['at']
            if type(pos) is not int or not 0<=pos<=len(lines) or pos in blocks:
                raise ValueError()
            if columns:
                share=columns.get('split',50)/100
                pic=dict(pic,ratio=min(.74*(share if pic['side']==0 else 1-share),pic['ratio']))
            drawing,png=picture_xml(pic,len(media)+2)
            media.append(png)
            if columns:
                side=pic['side']
                if type(side) is not int or side not in (0,1) or side in images:
                    raise ValueError()
                images[side]=drawing
            else:
                drawings[pos]=drawings.get(pos,'')+drawing
        if columns:
            paired_columns(columns,lines,blocks,feet,images)
        if page.get('heading') or selected:
            titles[page['first']]=page.get('heading') or selected[0]
    footers=[]
    paged=bool(feet or (layout and any(page.get('flow') for page in layout or []) and any(re.fullmatch(r'【第 [0-9]+ 页】',v) for v in lines)))
    def section(n):
        ref=f'<w:footerReference w:type="default" r:id="footer{n}"/>' if feet else ''
        return f'<w:sectPr>{ref}<w:type w:val="nextPage"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1200" w:bottom="1600" w:left="1440" w:right="1440" w:footer="580"/></w:sectPr>'
    if paged:
        footers.append([])
    for i, line in enumerate(lines):
        if i in drawings:
            paragraphs.append(drawings[i])
        if paged and re.fullmatch(r'【第 \d+ 页】',line):
            if i:
                if len(footers)>=10:
                    raise ValueError()
                paragraphs.append('<w:p><w:pPr>'+section(len(footers))+'</w:pPr></w:p>')
                footers.append([])
            continue
        if i in feet:
            if line.strip():
                footers[-1].append('<w:p><w:pPr><w:spacing w:after="40"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial Unicode MS" w:eastAsia="Arial Unicode MS"/><w:sz w:val="18"/><w:color w:val="454545"/></w:rPr><w:t>'+escape(line)+'</w:t></w:r></w:p>')
            continue
        if i in blocks:
            paragraphs.append(blocks[i])
            continue
        if layout and line=='〔页脚候选，需核对〕':
            continue
        title = i == 0 and len(line) <= 48
        style = '<w:pStyle w:val="Title"/>' if title else ''
        if (tables or layout) and i and re.fullmatch(r'【第 \d+ 页】', line):
            style = '<w:pageBreakBefore/>'
        ink=''
        if i in titles:
            pic=titles[i]
            size=int(max(18,min(50,pic['size'])))
            bold='' if pic.get('body') else '<w:b/>'
            if bold:
                style+='<w:keepNext/><w:keepLines/>'
            ink=f'{bold}<w:color w:val="'+rgb(pic['ink'])+f'"/><w:sz w:val="{size}"/>'
        runs = '<w:tab/>'.join('<w:t xml:space="preserve">'+escape(t)+'</w:t>' for t in line.split('\t'))
        if layout and re.search(r'[一-鿿]',line):
            style+='<w:widowControl/><w:kinsoku/><w:overflowPunct w:val="0"/>'
        paragraphs.append('<w:p><w:pPr>'+style+'<w:spacing w:after="140" w:line="380" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial Unicode MS" w:eastAsia="Arial Unicode MS" w:hAnsi="Arial Unicode MS"/>'+ink+'</w:rPr>'+runs+'</w:r></w:p>')
    if len(lines) in drawings:
        paragraphs.append(drawings[len(lines)])
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        types=''.join(f'<Override PartName="/word/footer{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' for i in range(1,len(footers)+1))
        if layout or tables:
            scan_office_parts(z)
            types+=''.join(f'<Override PartName="/word/{part}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.{mime}+xml"/>' for part,mime in [('settings','settings'),('fontTable','fontTable')])
        z.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'+types+'</Types>')
        def link(path, kind, target):
            z.writestr(path, f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{R}/{kind}" Target="{target}"/></Relationships>')
        link('_rels/.rels','officeDocument','word/document.xml')
        rels=f'<Relationship Id="rId1" Type="{R}/styles" Target="styles.xml"/>'
        if layout or tables:
            rels+=''.join(f'<Relationship Id="scan{part}" Type="{R}/{part}" Target="{part}.xml"/>' for part in ('settings','fontTable'))
        for n,content in enumerate(footers,1):
            rels+=f'<Relationship Id="footer{n}" Type="{R}/footer" Target="footer{n}.xml"/>'
            z.writestr(f'word/footer{n}.xml',f'<w:ftr xmlns:w="{W}">'+(''.join(content) or '<w:p/>')+'</w:ftr>')
        for n,image in enumerate(media,2):
            z.writestr(f'word/media/scan{n}.png',image)
            rels+=f'<Relationship Id="rId{n}" Type="{R}/image" Target="media/scan{n}.png"/>'
        z.writestr('word/_rels/document.xml.rels',f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{rels}</Relationships>')
        z.writestr('word/styles.xml', f'<w:styles xmlns:w="{W}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Arial Unicode MS" w:hAnsi="Arial Unicode MS" w:eastAsia="Arial Unicode MS"/><w:sz w:val="24"/><w:lang w:eastAsia="zh-CN"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:color w:val="000000"/><w:sz w:val="36"/></w:rPr></w:style></w:styles>')
        last=section(len(footers)) if paged else '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:bottom="1440" w:left="1440" w:right="1440"/></w:sectPr>'
        z.writestr('word/document.xml', f'<w:document xmlns:w="{W}" xmlns:r="{R}"><w:body>'+''.join(paragraphs)+last+'</w:body></w:document>')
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


def ordinary(p, ns):
    # 只允许删除普通正文。带书签、编号、绘图、分页等结构的段落不能整段删除。
    if p.tag != ns+'p' or any(e.tag not in (ns+'pPr', ns+'r') for e in p):
        return False
    if any(child.tag not in (ns+'rPr', ns+'t') for r in p.findall(ns+'r') for child in r):
        return False
    style = p.find(ns+'pPr/'+ns+'pStyle')
    if style is not None and style.get(ns+'val') not in ('Normal', 'BodyText', '正文'):
        return False
    return all(e.tag not in {ns+'sectPr', ns+'numPr', ns+'outlineLvl', ns+'pageBreakBefore',
                             ns+'pPrChange', ns+'rPrChange'} for e in p.iter())


def new_paragraph(value, template, ns):
    if '\t' in value:
        raise ValueError()
    p = ET.Element(ns+'p')
    props = template.find(ns+'pPr')
    if props is not None:
        p.append(props)
    run = ET.SubElement(p, ns+'r')
    style = template.find(ns+'r/'+ns+'rPr')
    if style is not None:
        run.append(style)
    ET.SubElement(run, ns+'t', {'{http://www.w3.org/XML/1998/namespace}space':'preserve'}).text = value
    return ET.tostring(p, encoding='utf-8')


def paragraph_changes(content, target, groups, spans, ns):
    old, new = content.split('\n'), target.split('\n')
    offsets, pos, edits = [], 0, []
    for line in old:
        offsets.append(pos)
        pos += 1 + line.count('\t')
    if len(old) * len(new) > 8_000_000:
        if len(old) != len(new):
            raise ValueError()
        changes = [('replace', 0, len(old), 0, len(new))]
    else:
        changes = SequenceMatcher(None, old, new, autojunk=False).get_opcodes()
    for op, i, j, k, l in changes:
        if op == 'equal':
            continue
        paired = min(j-i, l-k)
        for n in range(paired):
            a, b = old[i+n], new[k+n]
            if a.count('\t') != b.count('\t'):
                raise ValueError()
            for t, value in enumerate(b.split('\t')):
                edits.extend(update_runs(groups[offsets[i+n]+t], value))
        for row in range(i+paired, j):
            if row not in spans:
                raise ValueError()
            start, end, _ = spans[row]
            edits.append((start, end, b''))
        if k+paired < l:
            if j in spans:
                point, _, template = spans[j]
            elif j-1 in spans:
                _, point, template = spans[j-1]
            else:
                raise ValueError()
            added = b''.join(new_paragraph(v, template, ns) for v in new[k+paired:l])
            edits.append((point, point, added))
    return sorted(edits)


def comment_index(raw, ns):
    if not raw:
        return {}
    tree = ET.fromstring(raw)
    q = '{'+ns
    if tree.tag != q+'comments':
        raise ValueError()
    records = {}
    for node in tree.findall(q+'comment'):
        key = node.get(q+'id')
        if not key or key in records or len(records) >= 500:
            raise ValueError()
        ps = node.findall(q+'p')
        lines = [''.join(t.text or '' for t in para.iter(q+'t')) for para in ps]
        allowed = {'comment', 'p', 'pPr', 'r', 'rPr', 't', 'annotationRef', 'proofErr'}
        def safe(e):
            return e.tag in {q+x for x in allowed} and (e.tag in (q+'pPr', q+'rPr') or all(safe(c) for c in e))
        value = '\n'.join(lines)
        records[key] = dict(id=key, author=node.get(q+'author', ''), text=value,
                            editable=bool(lines and all(lines) and len(value)<=4000 and safe(node)))
    return records


def edit_comments(raw, ns, changes):
    records = comment_index(raw, ns)
    targets = {}
    for change in changes:
        key, text = change['id'], change['text']
        record = records[key]
        if (key in targets or not record['editable'] or not isinstance(text, str)
                or not text.strip() or len(text)>4000 or text==record['text']
                or re.search(r'[\x00-\x09\x0b-\x1f\ufffe\uffff]', text)
                or text.count('\n') != record['text'].count('\n')):
            raise ValueError()
        targets[key] = text
    parser = expat.ParserCreate(namespace_separator='}')
    runs = {}
    def begin(tag, attrs):
        nonlocal key, start, opening
        if tag == ns+'comment':
            key = attrs[ns+'id']
        if key not in targets:
            return
        if tag == ns+'p':
            runs.setdefault(key, []).append([])
        if tag == ns+'t':
            pos = parser.CurrentByteIndex
            start = raw.index(b'>', pos)+1
            opening = raw[pos:start]
    def finish(tag):
        nonlocal key
        if tag == ns+'comment':
            key = None
        if key in targets and tag == ns+'t' and not opening.endswith(b'/>'):
            end = parser.CurrentByteIndex
            value = ET.fromstring(b'<t>'+raw[start:end]+b'</t>').text or ''
            runs[key][-1].append((start,end,value,opening))
    key, start, opening = None, 0, b''
    parser.StartElementHandler = begin
    parser.EndElementHandler = finish
    parser.Parse(raw, True)
    edits = []
    for key, text in targets.items():
        for group, line in zip(runs[key], text.split('\n')):
            edits.extend(update_runs(group, line))
    result = splice(raw, sorted(edits))
    updated = comment_index(result, ns)
    if any(updated[k]['text'] != v for k,v in targets.items()):
        raise ValueError()
    return result


def splice(raw, edits):
    chunks, cursor = [], 0
    for start, end, value in edits:
        if start < cursor:
            raise ValueError()
        chunks.extend((raw[cursor:start], value))
        cursor = end
    chunks.append(raw[cursor:])
    return b''.join(chunks)


def layout(tree, q, content, records):
    # 行号与正文提取共用换行规则，不以文字相似度猜测单元格。
    line = -content[:len(content)-len(content.lstrip())].count('\n')
    count = len(content.strip().split('\n'))
    starts, anchors = {}, {}
    for event, node in ET.iterparse(io.BytesIO(tree), events=('start','end')):
        if event == 'start':
            if node.tag == q+'tc':
                starts[len(starts)] = line
            if node.tag in (q+'commentRangeStart', q+'commentReference'):
                anchors.setdefault(node.get(q+'id'),line)
        elif node.tag in (q+'p',q+'br',q+'cr'):
            line += 1
    for key, record in records.items():
        row = anchors.get(key,-1)
        record['line'] = row if 0 <= row < count else None
    root = ET.fromstring(tree)
    cells = {cell:starts[i] for i,cell in enumerate(root.iter(q+'tc'))}
    tables = []
    if len(cells)>3000 or len(list(root.iter(q+'tbl')))>100:
        raise ValueError()
    for table in root.iter(q+'tbl'):
        rows, active = [], {}
        for r, tr in enumerate(table.findall(q+'tr')):
            line_cells, next_active = [], {}
            col = 0
            for tc in tr.findall(q+'tc'):
                span = tc.find(q+'tcPr/'+q+'gridSpan')
                width = int(span.get(q+'val','1')) if span is not None else 1
                if width<1 or width>128:
                    raise ValueError()
                merge = tc.find(q+'tcPr/'+q+'vMerge')
                if merge is not None and merge.get(q+'val','continue')=='continue' and col in active:
                    active[col]['height'] += 1
                    next_active[col] = active[col]
                else:
                    size = sum(1 for n in tc.iter() if n.tag in (q+'p',q+'br',q+'cr'))
                    first = cells[tc]
                    nested = tc.find('.//'+q+'tbl') is not None
                    cell = dict(col=col,width=width,height=1,start=first,size=size,nested=nested,
                                editable=not nested and size>0 and first>=0 and first+size<=count)
                    if merge is not None:
                        next_active[col] = cell
                    line_cells.append(cell)
                col += width
            rows.append(line_cells)
            active = next_active
        tables.append(rows)
    return dict(tables=tables, comments=list(records.values()))


def patch(data, text, changes=None, inspect=False):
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
                if sys.argv[1] == 'preview' and any(x in xml.lower() for x in
                        ('oleobject', 'ddeauto', 'includetext', 'includepicture', 'attachedtemplate', 'altchunk', 'vbaproject')):
                    raise ValueError()
                if key == 'word/settings.xml' and any(x in xml for x in ('documentProtection', 'trackRevisions')):
                    raise ValueError()
                if key.endswith('.rels'):
                    for rel in ET.fromstring(xml):
                        if rel.get('TargetMode', '').lower() == 'external' or re.match(r'^[a-zA-Z]+:|^//', rel.get('Target', '')):
                            raise ValueError()
        raw = z.read('word/document.xml')
        parser = expat.ParserCreate(namespace_separator='}')
        tree = ET.fromstring(raw)
        ns = tree.tag[1:].split('}')[0] + '}'
        q = '{'+ns
        body = tree.find(q+'body')
        direct = iter(body.findall(q+'p'))
        path, spans, empty, paras = [], {}, {}, []
        line, pending = 0, None
        parts, groups, current = [], [[]], []
        def begin(tag, attrs):
            nonlocal pending
            if tag == ns+'p' and path == [ns+'document', ns+'body']:
                node = next(direct)
                if ordinary(node, q):
                    pending = (parser.CurrentByteIndex, line, node)
            if tag == ns+'p' and ns+'tc' in path:
                paras.append((parser.CurrentByteIndex,len(groups)-1))
            path.append(tag)
            if tag in (ns+x for x in ('ins','del','moveFrom','moveTo','instrText','fldSimple','fldChar','altChunk','sdt','vanish')):
                raise ValueError()
            if tag == ns+'t':
                pos = parser.CurrentByteIndex
                start = raw.index(b'>', pos)+1
                current.append((start, raw[pos:start]))
        def finish(tag):
            nonlocal pending, line
            path.pop()
            if tag == ns+'p' and ns+'tc' in path:
                pos, group = paras.pop()
                end = raw.index(b'>',pos)+1
                if group==len(groups)-1 and not groups[group]:
                    empty[group]=(pos,end,parser.CurrentByteIndex)
            if tag == ns+'p' and pending and len(path)==2:
                start, row, node = pending
                end = raw.index(b'>', start)+1
                if raw[end-2:end] != b'/>':
                    end = raw.index(b'>', parser.CurrentByteIndex)+1
                if row == line:
                    spans[row] = (start, end, node)
                pending = None
            if tag in (ns+'p', ns+'br', ns+'cr'):
                line += 1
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
        comments = z.read('word/comments.xml') if 'word/comments.xml' in names else None
        if inspect:
            return layout(raw,q,content,comment_index(comments,ns))
        if changes:
            comments = edit_comments(comments,ns,changes)
        text = text.replace('\r\n','\n').replace('\r','\n')
        target = content[:len(content)-len(content.lstrip())]+text+content[len(content.rstrip()):]
        if tree.find('.//'+q+'tbl') is not None or comments:
            # 对带表格或批注的文件按原位置修改，防止连续相同文字被移到临近单元格。
            new = re.split(r'[\t\n]',target)
            if re.findall(r'[\t\n]',content)!=re.findall(r'[\t\n]',target):
                raise ValueError()
            edits = []
            for i,(group,value) in enumerate(zip(groups,new)):
                if i in empty and value:
                    start,end,close = empty[i]
                    run = ET.Element(q+'r')
                    ET.SubElement(run,q+'t',{'{http://www.w3.org/XML/1998/namespace}space':'preserve'}).text = value
                    insert = ET.tostring(run,encoding='utf-8')
                    if raw[end-2:end]==b'/>':
                        tag = raw[start+1:end-2].split()[0]
                        edits.append((end-2,end,b'>'+insert+b'</'+tag+b'>'))
                    else:
                        edits.append((close,close,insert))
                else:
                    edits.extend(update_runs(group,value))
            edits.sort()
        else:
            edits = paragraph_changes(content, target, groups, spans, q)
        document = splice(raw, edits)
        out = io.BytesIO()
        with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as dest:
            for name in names:
                dest.writestr(name, document if name=='word/document.xml' else comments if name=='word/comments.xml' else z.read(name))
    result = out.getvalue()
    if len(result) > 5_000_000 or extract(result).decode('utf-8') != text.strip():
        raise ValueError()
    return result



# 交付副本单独处理。仅剪掉指定 XML 节点，保留命名空间前缀、域、图文版式和兼容性声明。
def without_nodes(raw, remove):
    parser = expat.ParserCreate(namespace_separator='}')
    cuts, stack = [], []
    def start(tag, attrs):
        stack.append(parser.CurrentByteIndex if remove(tag, attrs) else None)
    def end(tag):
        pos = stack.pop()
        if pos is None or any(x is not None for x in stack):
            return
        stop = parser.CurrentByteIndex
        if raw[stop:stop+2] == b'</' and raw[stop-2:stop] != b'/>':
            stop = raw.index(b'>', stop)+1
        cuts.append((pos,stop,b''))
    parser.StartElementHandler, parser.EndElementHandler = start, end
    parser.Parse(raw, True)
    return splice(raw, cuts) if cuts else raw


def external_copy(data):
    import posixpath
    from urllib.parse import unquote
    before = extract(data)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        if sum(x.file_size for x in z.infolist()) > 48000000:
            raise ValueError()
        parts = {n:z.read(n) for n in z.namelist() if not n.endswith('/')}
        if len(set(n.casefold() for n in parts)) != sum(not n.endswith('/') for n in z.namelist()):
            raise ValueError()
    if '[Content_Types].xml' not in parts:
        raise ValueError()
    removed, references = set(), {}
    def private(kind):
        kind = kind.lower().rsplit('/',1)[-1]
        return kind.startswith(('comment','threadedcomment')) or kind in ('people','person','persons')
    def target(name, rel):
        value = unquote(rel.get('Target','')).split('#')[0]
        return posixpath.normpath(posixpath.join(posixpath.dirname(posixpath.dirname(name)),value)).lstrip('/')
    def local(tag):
        return tag.rsplit('}',1)[-1]
    def marker(tag):
        return local(tag) in ('commentRangeStart','commentRangeEnd','commentReference','annotationRef')
    for name, raw in parts.items():
        key = name.lower()
        if ('..' in name.split('/') or name.startswith('/') or '\\' in name or '%' in name or
                any(x in key for x in ('vbaproject','activex/','embeddings/','_xmlsignatures/','afchunk'))):
            raise ValueError()
        if key.startswith('word/') and key.endswith('.xml') and private(key.split('/')[-1].split('.')[0]):
            removed.add(name)
        if not key.endswith(('.xml','.rels')):
            continue
        xml = raw.decode('utf-8-sig')
        if any(x in xml.lower() for x in ('<!doctype','<!entity','macroenabled','\x00')):
            raise ValueError()
        root = ET.fromstring(raw)
        if private(local(root.tag)) and key.startswith('word/'):
            removed.add(name)
        if key == '[content_types].xml':
            for node in root:
                mime = node.get('ContentType','').lower()
                if 'comment' in mime or mime.endswith(('.people+xml','.person+xml')):
                    removed.add(unquote(node.attrib['PartName']).lstrip('/'))
        elif key.endswith('.rels'):
            for rel in root:
                if rel.get('TargetMode','').lower()=='external':
                    continue
                dest = target(name,rel)
                if private(rel.get('Type','')):
                    removed.add(dest)
                else:
                    references.setdefault(dest,set()).add(name)
        elif key.startswith('word/'):
            for node in root.iter():
                tag = local(node.tag)
                if (tag in ('ins','del','delText','delInstrText','moveFrom','moveTo','cellIns','cellDel',
                            'cellMerge','altChunk','conflictIns','conflictDel','customXmlInsRangeStart','customXmlDelRangeStart')
                        or tag in ('tblGridChange','numberingChange') or tag.endswith('PrChange') or tag.startswith(('moveFromRange','moveToRange'))):
                    raise ValueError('revision')
    # 批注图片只在没有正文、页眉等其他引用时移除。
    for name in list(removed):
        folder, leaf = posixpath.split(name)
        removed.add(posixpath.join(folder,'_rels',leaf+'.rels'))
    for dest, sources in references.items():
        if sources <= removed and dest not in removed:
            if not dest.lower().startswith('word/media/') or dest.endswith('.xml'):
                raise ValueError()
            removed.add(dest)
    if any(part in removed and not refs <= removed for part,refs in references.items()):
        raise ValueError()
    if 'word/document.xml' in removed:
        raise ValueError()
    out = io.BytesIO()
    with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as dest:
        for name, raw in parts.items():
            if name in removed:
                continue
            if name.lower().endswith(('.xml','.rels')):
                def drop(tag, attrs):
                    if name.lower().endswith('.rels'):
                        return private(attrs.get('Type','')) or (attrs.get('TargetMode','').lower()!='external' and target(name,attrs) in removed)
                    if name.lower() == '[content_types].xml':
                        return unquote(attrs.get('PartName','')).lstrip('/') in removed
                    if name.lower() == 'docprops/core.xml':
                        return local(tag) in ('creator','lastModifiedBy','description','revision')
                    return name.lower().startswith('word/') and marker(tag)
                raw = without_nodes(raw,drop)
                root = ET.fromstring(raw)
                if any(drop(node.tag,node.attrib) for node in root.iter()):
                    raise ValueError()
            # 两次独立下载的同一稿须能逐字节核对，不写入打包时间和本机属性。
            dest.writestr(zipfile.ZipInfo(name),raw,compress_type=zipfile.ZIP_DEFLATED)
    result = out.getvalue()
    if extract(result)!=before:
        raise ValueError()
    return result



# 只扫描已经去批注的交付副本。发现项不返回原文或上下文。
RULES = [
    ('内部标识', r'内部(?:核阅|流转|资料|使用|传阅|文件|讨论|参考)|仅供内部|请勿外传|不得外传|禁止外传|不对外公开|秘密★|机密★|绝密★'),
    ('证件号码', r'(?<!\d)[1-9]\d{5}(?:19|20)\d{2}[01]\d[0-3]\d{4}[\dxX](?!\d)'),
    ('手机号码', r'(?<!\d)(?:\+?86[- ]?)?1[3-9]\d[- ]?\d{4}[- ]?\d{4}(?!\d)'),
    ('电子邮箱', r'(?<![\w.+-])[\w.+-]{1,64}@[a-z0-9.-]{1,180}\.[a-z]{2,24}', re.I|re.ASCII),
    ('疑似账号', r'(?<!\d)(?:\d[ -]?){15,18}\d(?!\d)'),
    ('疑似凭证', r'(?:口令|密码|密钥|api[_-]?key|access[_-]?token|password)\s*[:=：]\s*[^\s，；,;]{1,512}'),
]
RULES = [(r[0],re.compile(r[1],r[2] if len(r)>2 else re.I)) for r in RULES]


def findings(value):
    found = []
    for kind, rule in RULES:
        for m in rule.finditer(value):
            found.append((m.start(),-m.end(),kind))
            if len(found)>200:
                raise ValueError()
    end = 0
    for lo, neg, kind in sorted(found):
        if lo>=end:
            end = -neg
            yield lo,end,kind


def review_part(raw, label, check):
    # 用字节位置修改 w:t，保留原有前缀、字体、合并单元格和域结构。
    parser = expat.ParserCreate(namespace_separator='}')
    ns = (W+'}', 'http://purl.oclc.org/ooxml/wordprocessingml/main}')
    rows, paragraphs, tables, stack, cuts = [], [], [], [], []
    number = table = fields = 0
    def start(tag, attrs):
        nonlocal number, table, fields
        local = tag.split('}')[-1] if tag.startswith(ns) else ''
        stack.append((local,parser.CurrentByteIndex))
        if local=='tbl':
            table+=1
            tables.append([table,0,0,0])
        elif local=='tr' and tables:
            tables[-1][1]+=1
            tables[-1][2:]=[0,0]
        elif local=='tc' and tables:
            tables[-1][2]+=1+tables[-1][3]
            tables[-1][3]=0
        elif local in ('gridSpan','gridBefore') and tables:
            n=int(next((v for k,v in attrs.items() if k.endswith('}val')),'1'))
            tables[-1][3 if local=='gridSpan' else 2]+=max(0,n-int(local=='gridSpan'))
        elif local=='fldChar':
            kind=next((v for k,v in attrs.items() if k.endswith('}fldCharType')),None)
            fields=max(0,fields+int(kind=='begin')-int(kind=='end'))
        elif local=='p':
            number+=1
            where=label+' · 第 '+str(number)+' 段'
            if tables:
                where+=' · 表 %d 第 %d 行第 %d 格'%tuple(tables[-1][:3])
            if any(t=='txbxContent' for t,_ in stack):
                where+=' · 文本框'
            paragraphs.append([where,[],False])
            rows.append(paragraphs[-1])
        elif local in ('tab','br','cr') and paragraphs:
            paragraphs[-1][1].append((None,None,' '))
        elif local=='t' and paragraphs and (fields or any(t=='fldSimple' for t,_ in stack)):
            paragraphs[-1][2]=True
    def end(tag):
        local,pos=stack.pop()
        if local=='tbl':
            tables.pop()
        elif local=='p':
            paragraphs.pop()
        elif local=='t' and paragraphs:
            stop=parser.CurrentByteIndex
            if raw[stop-2:stop]!=b'/>':
                begin=raw.index(b'>',pos)+1
                value=ET.fromstring(b'<v>'+raw[begin:stop]+b'</v>').text or ''
                paragraphs[-1][1].append((begin,stop,value))
    parser.StartElementHandler,parser.EndElementHandler=start,end
    parser.Parse(raw,True)
    for where,runs,locked in rows:
        value=''.join(run[2] for run in runs)
        edits=check(value,where,locked)
        if not edits:
            continue
        offset=0
        for begin,stop,part in runs:
            limit=offset+len(part)
            new=part
            for lo,hi,replacement in reversed(edits):
                if lo<limit and hi>offset and begin is not None:
                    new=new[:max(0,lo-offset)]+(replacement if lo>=offset else '')+new[max(0,hi-offset):]
            if part!=new:
                cuts.append((begin,stop,escape(new).encode('utf-8')))
            offset=limit
    result=splice(raw,sorted(cuts))
    ET.fromstring(result)
    return result


def review_copy(data, opts):
    import hashlib
    issues, kept, used = [], [], set()
    choices = opts['choices']
    def check(value,where,locked=False):
        edits=[]
        for lo,hi,kind in findings(value):
            key=hashlib.sha256((opts['scope']+'|'+str(len(issues))+'|'+where+'|'+str(lo)+'|'+kind).encode()).hexdigest()
            item=dict(id=key,where=where,kind=kind,position=lo+1,locked=locked)
            if kind=='内部标识':
                item['marker']=value[lo:hi]
            issues.append(item)
            if len(issues)>200:
                raise ValueError()
            if key not in choices:
                continue
            used.add(key)
            new=choices[key]
            if new is None:
                kept.append((where,kind,value[lo:hi]))
            elif locked or not isinstance(new,str) or len(new)>80 or re.search(r'[\x00-\x1f\ufffe\uffff]',new):
                raise ValueError()
            else:
                edits.append((lo,hi,new))
        return edits
    def revisit(data, action):
        if opts['format']=='docx':
            out=io.BytesIO()
            with zipfile.ZipFile(io.BytesIO(data)) as src,zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as dst:
                for name in src.namelist():
                    raw=src.read(name)
                    match=re.fullmatch(r'word/(document|header|footer|footnotes|endnotes)(\d*)\.xml',name,re.I)
                    if match:
                        label={'document':'正文','header':'页眉','footer':'页脚','footnotes':'脚注','endnotes':'尾注'}[match[1].lower()]
                        raw=review_part(raw,label+(' '+match[2] if match[2] else ''),action)
                    dst.writestr(zipfile.ZipInfo(name),raw,compress_type=zipfile.ZIP_DEFLATED)
            return out.getvalue()
        text=data.decode('utf-8')
        lines=text.splitlines(True)
        for i,line in enumerate(lines):
            for lo,hi,new in reversed(action(line,'第 %d 行'%(i+1))):
                if opts['format']=='csv' and re.search(r'[,;"=+@\t-]',new):
                    raise ValueError()
                line=line[:lo]+new+line[hi:]
            lines[i]=line
        return ''.join(lines).encode('utf-8')
    stem=opts.get('stem','')
    for lo,hi,new in reversed(check(stem,'文件名')):
        stem=stem[:lo]+new+stem[hi:]
    result=revisit(data,check)
    if issues and len(used)==len(issues):
        remaining=[]
        def verify(value,where,locked=False):
            remaining.extend((where,kind,value[lo:hi]) for lo,hi,kind in findings(value))
            return []
        verify(stem,'文件名')
        revisit(result,verify)
        if remaining!=kept:
            sys.exit(43)
    header=json.dumps(dict(issues=issues if len(used)!=len(issues) else [],used=list(used),stem=stem)).encode()
    return header+b'\n'+(result if len(used)==len(issues) else b'')



def pdf_findings(request):
    # Poppler 的坐标是按整页计算的点。只返回百分比和分类，不回传摘录。
    import math
    raw=request['layout']
    if '<!ENTITY' in raw or '<html' not in raw:
        raise ValueError()
    root=ET.fromstring(raw[raw.index('<html'):])
    pages=root.findall('.//{*}page')
    if not pages or len(pages)!=request['pages']:
        raise ValueError()
    issues=[]
    for number,page in enumerate(pages,1):
        width,height=float(page.attrib['width']),float(page.attrib['height'])
        if not all(math.isfinite(n) and n>0 for n in (width,height)):
            raise ValueError()
        has_text=False
        unclear=False
        def report(kind,boxes):
            issues.append(dict(page=number,pages=len(pages),kind=kind,boxes=boxes))
            if len(issues)>200:
                raise ValueError()
        for line in page.findall('.//{*}line'):
            parts,spans=[],[]
            offset=0
            for word in line.findall('.//{*}word'):
                text=''.join(word.itertext()).strip()
                if not text:
                    continue
                if '\ufffd' in text:
                    unclear=True
                has_text=True
                coords=[float(word.attrib[k]) for k in ('xMin','yMin','xMax','yMax')]
                if not all(math.isfinite(v) for v in coords):
                    raise ValueError()
                x,y,right,bottom=coords
                box=[round(100*v,4) for v in (x/width,y/height,(right-x)/width,(bottom-y)/height)]
                if min(box)<0 or right>width+1 or bottom>height+1 or min(box[2:])<=0:
                    unclear=True
                    box=None
                spans.append((offset,offset+len(text),box))
                parts.append(text)
                offset+=len(text)
            for start,end,kind in findings(''.join(parts)):
                boxes=[box for lo,hi,box in spans if lo<end and hi>start and box]
                report(kind,boxes[:50])
        if not has_text:
            report('扫描页或无文字层',[])
        elif unclear:
            report('文字层不完整',[])
        elif number in request['images']:
            report('含图片，需核对图中文字',[])
    return issues


def redacted_pdf(job):
    # 只用已清理的像素新建 PDF，不拷贝任何源对象或原始图层。
    import math
    import subprocess
    import zlib
    count=job['pages']
    masks=job['masks']
    if not 1<=count<=200 or not masks or any(not 1<=int(p)<=count for p in masks):
        raise ValueError()
    summary=subprocess.run([job['info'],'-f','1','-l',str(count),'-box','source.pdf'],
                           stdout=subprocess.PIPE,check=True,timeout=12).stdout.decode('utf-8','replace')
    dims=re.findall(r'^Page\s+(\d+)\s+size:\s+([\d.]+) x ([\d.]+) pts',summary,re.M)
    angles=re.findall(r'^Page\s+(\d+)\s+rot:\s+(-?\d+)',summary,re.M)
    if len(dims)!=count or len(angles)!=count:
        raise ValueError()
    output=io.BytesIO()
    output.write(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
    offsets=[]
    def obj(content):
        offsets.append(output.tell())
        output.write(b'%d 0 obj\n'%(len(offsets))+content+b'\nendobj\n')
    def stream(data,props=b''):
        return b'<< '+props+b' /Length %d >>\nstream\n'%len(data)+data+b'\nendstream'
    obj(b'<< /Type /Catalog /Pages 2 0 R >>')
    obj(b'<< /Type /Pages /Count %d /Kids ['%count+b' '.join(b'%d 0 R'%(3+i*3) for i in range(count))+b'] >>')
    for i,(num,a,b) in enumerate(dims):
        if int(num)!=i+1 or angles[i][0]!=num:
            raise ValueError()
        width,height=float(a),float(b)
        if int(angles[i][1])%180:
            width,height=height,width
        if not all(1<=v<=14400 for v in (width,height)):
            raise ValueError()
        ppm=subprocess.run([job['raster'],'-f',num,'-l',num,'-singlefile','-scale-to','1500','source.pdf'],
                           stdout=subprocess.PIPE,check=True,timeout=15).stdout
        m=re.match(rb'P6\s+(\d+)\s+(\d+)\s+255\s',ppm)
        if not m:
            raise ValueError()
        w,h=map(int,m.groups())
        pixels=bytearray(ppm[m.end():])
        if len(pixels)!=3*w*h or min(w,h)<2 or max(w,h)>1501 or abs(w*height-h*width)>2*max(width,height):
            raise ValueError()
        for x,y,dx,dy in masks.get(num,[]):
            if not (0<=x<x+dx<=100.0001 and 0<=y<y+dy<=100.0001):
                raise ValueError()
            # 向外取整并覆盖抗锯齿边缘，任何原始像素都不进入选区。
            left=max(0,math.floor(w*x/100)-3)
            top=max(0,math.floor(h*y/100)-3)
            right=min(w,math.ceil(w*(x+dx)/100)+3)
            bottom=min(h,math.ceil(h*(y+dy)/100)+3)
            black=bytes((right-left)*3)
            for row in range(top,bottom):
                start=3*(row*w+left)
                pixels[start:start+len(black)]=black
        image=zlib.compress(pixels,6)
        obj(b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.4f %.4f] /Resources << /XObject << /PageImage %d 0 R >> >> /Contents %d 0 R >>'%
            (width,height,4+3*i,5+3*i))
        obj(stream(image,b'/Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode'%(w,h)))
        obj(stream(b'q %.4f 0 0 %.4f 0 0 cm /PageImage Do Q'%(width,height)))
        if output.tell()>30000000:
            raise ValueError()
    at=output.tell()
    output.write(b'xref\n0 %d\n0000000000 65535 f \n'%(len(offsets)+1))
    for offset in offsets:
        output.write(b'%010d 00000 n \n'%offset)
    output.write(b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'%(len(offsets)+1,at))
    return output.getvalue()


data = sys.stdin.buffer.read()
if sys.argv[1]=='redact':
    output=redacted_pdf(json.loads(data))
elif sys.argv[1]=='scan-risks':
    text=data.decode('utf-8')
    output=json.dumps(sorted({kind for line in text.splitlines() for _,_,kind in findings(line)})).encode()
elif sys.argv[1] == 'pdf-review':
    output=json.dumps(pdf_findings(json.loads(data)),ensure_ascii=False).encode('utf-8')
elif sys.argv[1] == 'review':
    with open('choices.json',encoding='utf-8') as options:
        output=review_copy(data,json.load(options))
elif sys.argv[1] == 'external':
    try:
        output = external_copy(data)
    except ValueError as err:
        if str(err)=='revision':
            sys.exit(42)
        raise
elif sys.argv[1] == 'preview':
    output = patch(data, extract(data).decode('utf-8'))
elif sys.argv[1] == 'scan-write':
    req = json.loads(data)
    output = create(req['text'], req['tables'], req.get('layout'))
elif sys.argv[1] == 'layout':
    output = json.dumps(patch(data, '', inspect=True), ensure_ascii=False).encode('utf-8')
elif sys.argv[1] == 'patch':
    with open('source.docx', 'rb') as source:
        request = json.loads(data)
        output = patch(source.read(), request['text'], request.get('comments'))
else:
    output = extract(data) if sys.argv[1] == 'read' else create(data.decode('utf-8'))
sys.stdout.buffer.write(output)
