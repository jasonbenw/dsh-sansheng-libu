import { crc32, deflateSync } from 'node:zlib'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const word=fileURLToPath(new URL('./word.py',import.meta.url))
const tool=(name,extra=[])=>[...extra,...['/usr/bin','/opt/homebrew/bin','/usr/local/bin'].map(dir=>join(dir,name))].find(existsSync)
const swift=process.platform==='darwin'&&tool('swift')
const python=tool('python3'), pdf=tool('pdftotext'), office=tool('soffice',['/Applications/LibreOffice.app/Contents/MacOS/soffice'])
let active=false
function run(binary,args,input,dir,timeout=45000){
  return new Promise((resolve,reject)=>{
    const child=execFile(binary,args,{timeout,killSignal:'SIGKILL',cwd:dir,maxBuffer:args.at(-1)==='redact'?30_100_000:['external','review'].includes(args.at(-1))?10_500_000:['patch','preview'].includes(args.at(-1))?5_000_000:2_000_000,encoding:'buffer',
      env:{...(binary===office&&process.platform==='darwin'&&existsSync(join(dir,'fonts.conf'))?
        {FONTCONFIG_FILE:join(dir,'fonts.conf')} : {}),PATH:'/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin',HOME:dir,TMPDIR:dir,LANG:'en_US.UTF-8'}},
      (err,out)=>err?reject(err):resolve(out))
    child.stdin.on('error',()=>{})
    child.stdin.end(input)
  })
}

// 只由签收后的交付流程使用，不向文档编辑接口开放。
export async function externalWord(bytes){
  if(!python)throw Error('缺少 Python 3，无法清理 Word 批注。')
  const dir=await mkdtemp(join(tmpdir(),'court-copy-'))
  try{
    const clean=await run(python,['-I','-S',word,'external'],bytes,dir,15000)
    if(!matches(clean,'docx'))throw Error()
    return clean
  }catch(err){
    if(err.code===42)throw Error('存在未处理的 Word 修订，请在 Word 中逐处接受或拒绝后重新签收。')
    throw Error('无法确认 Word 批注已清理，请检查文件格式、签名或嵌入对象。')
  }finally{await rm(dir,{recursive:true,force:true})}
}

export async function reviewCopy(bytes,options){
  if(!python)throw Error('本地检查需要 Python 3，尚未生成对外文件。')
  const dir=await mkdtemp(join(tmpdir(),'court-review-'))
  try{
    await writeFile(join(dir,'choices.json'),JSON.stringify(options),{flag:'wx',mode:0o600})
    const output=await run(python,['-I','-S',word,'review'],bytes,dir,15000)
    const split=output.indexOf(10)
    if(split<0)throw Error()
    const header=JSON.parse(output.subarray(0,split).toString('utf8'))
    return {...header,data:output.subarray(split+1)}
  }catch(err){
    if(err.code===43)throw Error('替换后仍有新的风险项，请修改替换文字再复查。')
    throw Error('无法完成检查。请核对文件编码、文档结构或替换文字，单份最多处理 200 处。')
  }finally{await rm(dir,{recursive:true,force:true})}
}

const modelName='PaddleOCR-VL-1.8-GGUF'
const engine=tool('llama-mtmd-cli'), raster=tool('pdftoppm')
const modelDir=join(homedir(),'.lmstudio','models','PaddlePaddle',modelName)
const model=join(modelDir,modelName+'.gguf'),vision=join(modelDir,modelName+'-mmproj.gguf')

function matches(bytes,format){
  const magic={pdf:'255044462d',docx:'504b0304',png:'89504e470d0a1a0a',jpg:'ffd8ff'}[format]
  return bytes.subarray(0,magic.length/2).toString('hex')===magic
}

export function tableText(text){
  if(!text.startsWith('<fcel>')&&!text.startsWith('<ecel>'))return text
  return text.split('<nl>').filter(Boolean).map(row=>row
    .replace(/<(fcel|ecel|lcel|ucel|xcel)>/g,'\t').replace(/^\t/,'')).join('\n')
}

// 保留模型给出的横纵合并关系，空白格独立存在。遇到错列或非矩形合并只显示文本。
export function scanGrid(text){
  if(!/^<(fcel|ecel)>/.test(text))return null
  const rows=text.replace(/<nl>$/,'').split('<nl>')
  if(rows.length>250)return null
  const grid=[],owners=[]
  let width
  for(const [r,line] of rows.entries()){
    const tokens=[...line.matchAll(/<([felux]cel)>/g)]
    width??=tokens.length
    if(!width||width>64||width!==tokens.length||tokens[0].index!==0)return null
    grid.push([]);owners.push([])
    for(const [c,token] of tokens.entries()){
      const kind=token[1][0],value=line.slice(token.index+token[0].length,tokens[c+1]?.index)
      if(/[\r\n\t]/.test(value))return null
      let cell
      if(kind==='f'||kind==='e'){
        cell={row:r,col:c,width:1,height:1}
        grid[r].push(cell)
      }else{
        cell=kind==='l'?owners[r][c-1]:owners[r-1]?.[c]
        if(!cell||value.trim()||kind==='x'&&cell!==owners[r][c-1])return null
        cell.width=Math.max(cell.width,c-cell.col+1)
        cell.height=Math.max(cell.height,r-cell.row+1)
      }
      owners[r].push(cell)
    }
  }
  for(const cells of grid)for(const cell of cells)
    for(let y=cell.row;y<cell.row+cell.height;y++)for(let x=cell.col;x<cell.col+cell.width;x++)
      if(owners[y][x]!==cell)return null
  return {rows:grid,width}
}

// 合并同一行内的笔画断点，不跨越真实行距。
function inkBands(values,threshold,gap){
  const out=[]
  for(let i=0;i<values.length;i++)if(values[i]>=threshold){
    const last=out.at(-1)
    if(last&&i-last.end<=gap+1)last.end=i
    else out.push({start:i,end:i})
  }
  return out
}

// 无框表格要求多行具有一致的留白分栏，避免把普通分段或双栏正文当作表格。
function openColumns(pixels,w,h,rows,stop){
  const lines=inkBands(rows.subarray(0,stop),4,4)
  if(lines.length<4||lines.length>100)return null
  const counts=new Uint32Array(w)
  for(const {start,end} of lines){
    if(end-start<5||end-start>h*.12)return null
    for(let y=start;y<=end;y++)for(let x=0;x<w;x++)if(pixels[y*w+x]<175)counts[x]++
  }
  const columns=inkBands(counts,2,Math.ceil(w*.04))
  if(columns.length<3||columns.length>24||columns.at(-1).end-columns[0].start<w*.5)return null
  for(const {start,end} of lines){
    let filled=0
    for(const col of columns){
      let n=0
      for(let y=start;y<=end&&n<12;y++)for(let x=col.start;x<=col.end&&n<12;x++)
        if(pixels[y*w+x]<175)n++
      if(n>=12)filled++
    }
    if(filled<Math.max(2,columns.length-1))return null
  }
  const edges=[0,...columns.slice(1).map((col,i)=>Math.round((columns[i].end+col.start)/2)),w]
  return edges.slice(1).map((x,i)=>x-edges[i])
}


// 判断独立网格和页面下方孤立的小字行。标题、正文与表格混排时优先保留全文。
export function pageFeatures({pixels,w,h}){
  const rows=new Uint32Array(h),cols=new Uint32Array(w)
  const first=Math.floor(h*.88)
  let left=w,right=-1,top=h,bottom=-1
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(pixels[y*w+x]>=199)continue
    rows[y]++;cols[x]++
    if(y>=first){
      left=Math.min(left,x);right=Math.max(right,x)
      top=Math.min(top,y);bottom=y
    }
  }
  const parts=inkBands(rows.subarray(first),3,3)
  const footer=right-left>=40&&parts.length>0&&parts.length<=4&&
    parts.every(({start,end})=>end-start>=4&&end-start<=Math.min(44,h*.035))&&
    top>=first+4&&!rows.slice(top-8,top).some(n=>n>2)?{left,right,top,bottom}:null
  const footers=footer?parts.map(({start,end})=>{
    let left=w,right=-1
    for(let y=first+start;y<=first+end;y++)for(let x=0;x<w;x++)if(pixels[y*w+x]<199){
      left=Math.min(left,x);right=Math.max(right,x)
    }
    return {left,right,top:first+start,bottom:first+end}
  }):[]
  const bands=(values,threshold)=>values.reduce((num,n,i)=>num+Number(n>=threshold&&(!i||values[i-1]<threshold)),0)
  const a=rows.findIndex(n=>n>w*.45),b=rows.findLastIndex(n=>n>w*.45)
  const table=a>=0&&b-a>h*.15&&bands(rows,w*.45)>=3&&bands(cols,(b-a)*.65)>=3&&
    !rows.slice(0,Math.max(0,a-4)).some(n=>n>5)&&!rows.slice(b+5,footer?.top??h).some(n=>n>5)
  const open=table?null:openColumns(pixels,w,h,rows,footer?.top??h)
  const borders=table?inkBands(cols,(b-a)*.65,3).map(v=>v.start):[]
  const yGrid=table?inkBands(rows,w*.45,3).map(v=>v.start):[]
  const heights=table?yGrid.slice(1).map((y,i)=>y-yGrid[i]):[]
  return {footer,footers,heights,table:table||!!open,borderless:!!open,
    widths:open||borders.slice(1).map((x,i)=>x-borders[i])}

}

async function readFooter(dir,bytes,page,box,original){
  let input
  if(original){
    const {w,h,pixels}=original
    const x=Math.max(0,box.left-10),y=Math.max(0,box.top-10)
    const width=(Math.min(w,box.right+11)-x)*3,height=(Math.min(h,box.bottom+11)-y)*3
    const out=Buffer.alloc(width*height)
    for(let r=0;r<height;r++)for(let c=0;c<width;c++)
      out[r*width+c]=pixels[(y+Math.floor(r/3))*w+x+Math.floor(c/3)]
    input=pgm({pixels:out,w:width,h:height})
  }else{
    const x=Math.max(0,box.left-12)*3,y=Math.max(0,box.top-12)*3
    const args=['-f',String(page),'-l',String(page),'-singlefile','-gray','-scale-to','4800',
      '-x',String(x),'-y',String(y),'-W',String((box.right-box.left+25)*3),'-H',String((box.bottom-box.top+25)*3),'-',join(dir,'footer')]
    await run(raster,args,bytes,dir,15000)
    input=await readFile(join(dir,'footer.pgm'))
  }
  const result=await run(probe,['stdin','stdout','--psm','7','-l','eng+chi_sim'],input,dir,6000)
  const line=result.toString().replace(/\s+/g,' ').trim()
  return line.length<=400&&/[\p{L}\d]{2}/u.test(line)?line:''
}

// 仅在尾部唯一编号有一个易混字符时并列核对，不自动修改原读数。
export function footerVariant(lines,value){
  const key=v=>v.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  const needle=key(value)
  if(needle.length<8||!/\d/.test(needle))return -1
  const matches=[]
  for(let i=Math.max(0,lines.length-6);i<lines.length;i++){
    if(lines[i].includes('\t'))continue
    const word=key(lines[i])
    if(word.length!==needle.length)continue
    const diff=[...word].map((c,j)=>c+needle[j]).filter(pair=>pair[0]!==pair[1])
    if(diff.length===1&&['0o','o0','1l','l1','i1','1i'].includes(diff[0]))matches.push(i)
  }
  return matches.length===1?matches[0]:-1
}

// 主识别与复读的中文标签不同时，只把同一短编号列作待核对选项。
export function lowFooter(lines,value){
  const i=lines.findLastIndex(v=>v.trim())
  const line=lines[i]?.trim()
  if(!line||line.length>48||value.length>48||line.includes('\t')||!/[一-鿿]{2}/.test(line))return -1
  const code=line.match(/([A-Za-z]{2,10}[-_]\d{2,12})$/)?.[1]
  if(!code||lines.filter(v=>v.includes(code)).length!==1)return -1
  const read=value.trim().split(/\s+/).at(-1).replace(/[!Il]$/,'1')
  return read.toUpperCase()===code.toUpperCase()?i:-1
}

export function footerResult(body,line){
  const compact=s=>s.replace(/\s/g,'')
  line=line.split('\n').filter(s=>s.trim()&&!compact(body).includes(compact(s))).join('\n')
  if(!line)return body
  return body+'\n\n〔页脚候选，需核对〕\n'+line
}


// 纠偏只使用临时灰度图。置信不足、彩色照片或解码失败时保留原始输入。
function scanPixels(raw){
  const pgm=/^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(raw.subarray(0,64).toString('ascii'))
  if(pgm){
    const w=Number(pgm[1]),h=Number(pgm[2]),pixels=raw.subarray(pgm[0].length)
    if(w*h!==pixels.length||Math.max(w,h)>1600)throw Error()
    return {pixels,w,h}
  }
  if(raw.length<54||raw.toString('ascii',0,2)!=='BM'||raw.readUInt32LE(30)!==0)throw Error()
  const w=raw.readInt32LE(18),height=raw.readInt32LE(22),h=Math.abs(height)
  const pos=raw.readUInt32LE(10),n=raw.readUInt16LE(28)/8,stride=Math.ceil(w*n/4)*4
  if(w<1||!h||Math.max(w,h)>1600||![3,4].includes(n)||pos<54||pos+h*stride>raw.length)throw Error()
  const pixels=Buffer.alloc(w*h)
  for(let y=0;y<h;y++){
    let i=pos+(height<0?y:h-1-y)*stride
    for(let x=0;x<w;x++,i+=n)pixels[y*w+x]=(29*raw[i]+150*raw[i+1]+77*raw[i+2])>>8
  }
  return {pixels,w,h}
}

function grayPng(pixels,w,h,channels=1){
  const chunk=(tag,data)=>{
    const out=Buffer.alloc(12+data.length)
    out.writeUInt32BE(data.length)
    out.write(tag,4)
    data.copy(out,8)
    out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4)
    return out
  }
  const head=Buffer.alloc(13)
  head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=8;head[9]=channels===3?2:0
  const stride=w*channels
  const rows=Buffer.alloc((stride+1)*h)
  for(let y=0;y<h;y++)pixels.copy(rows,y*(stride+1)+1,y*stride,(y+1)*stride)
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),
    chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
}

export function prepareScan(raw){
  const {pixels,w,h}=scanPixels(raw)
  if(Math.min(w,h)<96)return null
  const hist=new Uint32Array(256)
  for(const v of pixels)hist[v]++
  const quantile=p=>{
    let count=0
    for(let i=0;i<256;i++)if((count+=hist[i])>=pixels.length*p)return i
    return 255
  }
  const low=quantile(.003),high=quantile(.96),range=high-low
  if(high<135||range<10)return null
  const points=[],limit=high-range*.48,step=Math.max(1,Math.floor(Math.max(w,h)/500))
  let total=0
  for(let y=step;y<h-step;y+=step)for(let x=step;x<w-step;x+=step){
    total++
    if(pixels[y*w+x]<limit)points.push([x,y])
  }
  if(points.length<100||points.length>total*.28)return null
  // 寻找文字行投影的峰值，忽略幅度小、方向不确定和超出可纠范围的结果。
  function score(degrees){
    const slope=Math.tan(degrees*Math.PI/180)
    const rows=new Uint32Array(h+w),unit=Math.max(1,step)
    let sum=0
    for(const [x,y] of points){
      const row=Math.floor((y+(x-w/2)*slope+w/2)/unit)
      sum+=2*rows[row]+1
      rows[row]++
    }
    return sum
  }
  const zero=score(0)
  let peak=zero,angle=0
  for(let i=-12;i<=12;i++){
    const value=score(i)
    if(value>peak){angle=i;peak=value}
  }
  const coarse=angle
  for(let k=-4;k<=4;k++){
    const trial=coarse+k*.2,value=score(trial)
    if(value>peak){angle=trial;peak=value}
  }
  if(Math.abs(angle)<.8||Math.abs(angle)>10||peak<zero*1.16)angle=0
  const enhance=range<150
  if(!angle&&!enhance)return null
  const radians=angle*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians)
  const width=Math.ceil(w*c+h*Math.abs(s)),height=Math.ceil(h*c+w*Math.abs(s))
  const out=Buffer.alloc(width*height,255)
  // 旋转插值会平滑细笔画，仅在纠偏时补偿边缘，水平原图只拉伸对比度。
  const black=Math.max(high-range*1.8,quantile(.0003))
  const tone=v=>enhance?Math.min(255,Math.max(0,Math.round((v-black)*255/(high-black)))):Math.round(v)
  for(let row=0;row<height;row++){
    const y=row-(height-1)/2
    for(let col=0;col<width;col++){
      const x=col-(width-1)/2,u=c*x+s*y+(w-1)/2,v=c*y-s*x+(h-1)/2
      if(u<0||v<0||u>w-1||v>h-1)continue
      const a=Math.floor(u),b=Math.floor(v),i=b*w+a,dx=u-a,dy=v-b
      const j=a+1<w?i+1:i,next=b+1<h?w:0
      out[row*width+col]=tone((pixels[i]*(1-dx)+pixels[j]*dx)*(1-dy)+
        (pixels[i+next]*(1-dx)+pixels[j+next]*dx)*dy)
    }
  }
  if(angle&&enhance&&range<100){
    const source=Buffer.from(out)
    for(let y=3;y<height-3;y++)for(let x=3;x<width-3;x++){
      const pos=y*width+x,v=source[pos]
      const mean=(source[pos-3]+source[pos+3]+source[pos-3*width]+source[pos+3*width])/4
      out[pos]=Math.max(0,Math.min(255,Math.round(v+.7*(v-mean))))
    }
  }
  return {png:grayPng(out,width,height),angle,enhance}
}

// 只校正浅色纸张、四边完整、与背景有明显反差的照片。坐标不用于导出。
export function flattenSheet({pixels,w,h}){
  if(Math.min(w,h)<200)return null
  const corners=[0,w-1,w*(h-1),w*h-1].map(i=>pixels[i])
  const dark=Math.max(...corners)
  if(dark>228||dark-Math.min(...corners)>46)return null
  // 浅色桌面上的柔边纸张，以纸面亮度和四角背景的中点为界。
  let light=0
  for(let y=h>>2;y<.75*h;y+=8)for(let x=w>>2;x<.75*w;x+=8)
    light=Math.max(light,pixels[y*w+x])
  if(light-dark<26)return null
  const threshold=Math.max(159,(light+dark)/2)
  const p=Array(4),min=[Infinity,Infinity,Infinity,Infinity]
  for(let y=2;y<h-2;y+=2){
    for(let x=2;x<w-2;x+=2){
      const i=y*w+x
      if(pixels[i]<threshold||pixels[i+1]<threshold||pixels[i+w]<threshold)continue
      const scores=[x+y,y-x,-x-y,x-y]
      for(let j=0;j<4;j++)if(scores[j]<min[j]){
        min[j]=scores[j];p[j]=[x,y]
      }
    }
  }
  if(p.filter(Boolean).length!==4)return null
  const edge=[],d=Math.max(5,Math.round(Math.min(w,h)*.012))
  for(let i=0;i<4;i++){
    const [x,y]=p[i],[a,b]=p[(i+1)%4],dx=a-x,dy=b-y
    const len=Math.hypot(dx,dy)
    if(x<d||y<d||x>=w-d||y>=h-d||len<.48*(i%2?h:w))return null
    if(i%2?Math.abs(dy)<.88*len:Math.abs(dx)<.88*len)return null
    edge.push(len)
    let hits=0
    for(let k=1;k<40;k++){
      const sample=t=>pixels[Math.round(y+dy*k/40+t*dx/len)*w+Math.round(x+dx*k/40-t*dy/len)]
      if(sample(d)>=threshold&&sample(-d)<threshold&&sample(d)-sample(-d)>=18)hits++
    }
    if(hits<33)return null
  }
  const [[x,y],[a,b],[u,v],[j,k]]=p
  const dx=a-u,dy=b-v,ex=j-u,ey=k-v,sx=x-a+u-j,sy=y-b+v-k
  const det=dx*ey-ex*dy
  if(Math.abs(det)<w*h*.24||Math.hypot(sx,sy)<.025*Math.min(w,h))return null
  const g=(sx*ey-sy*ex)/det,l=(sy*dx-sx*dy)/det
  if(Math.max(Math.abs(g),Math.abs(l),Math.abs(g+l))>.62)return null
  const width=Math.min(1600,Math.round(Math.max(edge[0],edge[2])))
  const height=Math.min(1600,Math.round(Math.max(edge[1],edge[3])))
  const out=Buffer.alloc(width*height)
  // 单应变换从输出反查原图并双线性采样，不在原图上绘制。
  for(let row=0;row<height;row++){
    const t=row/(height-1)
    for(let col=0;col<width;col++){
      const s=col/(width-1),z=1+g*s+l*t
      const px=(x+(a*(1+g)-x)*s+(j*(1+l)-x)*t)/z
      const py=(y+(b*(1+g)-y)*s+(k*(1+l)-y)*t)/z
      const i=Math.floor(px),r=Math.floor(py),f=px-i,q=py-r,n=r*w+i
      out[row*width+col]=Math.round((1-q)*((1-f)*pixels[n]+f*pixels[n+1])+q*((1-f)*pixels[n+w]+f*pixels[n+w+1]))
    }
  }
  return {pixels:out,w:width,h:height}
}

export function turnSheet(sheet,turn){
  if(!turn)return sheet
  const {pixels,w,h}=sheet,out=Buffer.alloc(w*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x
    out[turn===1?x*h+h-1-y:turn===2?w*h-1-i:(w-1-x)*h+y]=pixels[i]
  }
  return {pixels:out,w:turn%2?h:w,h:turn%2?w:h}
}

const probe=tool('tesseract',['/usr/bin/tesseract'])
function thumbnail(sheet){
  const {w,h,pixels}=sheet
  if(Math.max(w,h)<1350)return sheet
  const width=w>>1,height=h>>1,out=Buffer.alloc(width*height)
  for(let row=0;row<height;row++)for(let col=0;col<width;col++){
    const i=2*(row*w+col)
    out[row*width+col]=(pixels[i]+pixels[i+1]+pixels[i+w]+pixels[i+w+1]+2)>>2
  }
  return {pixels:out,w:width,h:height}
}
function pgm({pixels,w,h}){
  return Buffer.concat([Buffer.from('P5\n'+w+' '+h+'\n255\n'),pixels])
}

export function bestTurn(scores){
  const [first,second]=[0,1,2,3].sort((a,b)=>scores[b]-scores[a])
  return scores[first]>=6&&scores[first]>scores[second]*1.45+2?first:null
}

// 用文字行的集中程度选择优先探测的轴。稀疏页、表格和方向不明的页面仍比较四向。
export function scanAxis({pixels,w,h}){
  const rows=new Uint32Array(h),cols=new Uint32Array(w)
  let ink=0
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(pixels[y*w+x]<150){rows[y]++;cols[x]++;ink++}
  }
  if(ink<500||ink>w*h*.24)return null
  const power=a=>a.reduce((s,n)=>s+n*n,0)*a.length
  const r=power(rows),c=power(cols)
  return r>c*1.5?0:c>r*1.5?1:null
}

// 只增强仍有笔画的高亮区域。限制增益，避免将空白区的压缩噪声变成文字。
export function recoverLight({pixels,w,h}){
  const step=Math.max(20,Math.round(Math.max(w,h)/30))
  const cols=Math.ceil(w/step),rows=Math.ceil(h/step)
  const gain=new Float32Array(cols*rows).fill(1)
  let faint=0,normal=0
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const hist=new Uint32Array(256)
    let count=0
    for(let j=y*step;j<Math.min(h,(y+1)*step);j+=2)
      for(let i=x*step;i<Math.min(w,(x+1)*step);i+=2){hist[pixels[j*w+i]]++;count++}
    let n=0,low=0
    while(low<255&&(n+=hist[low])<count*.045)low++
    if(low<110)normal++
    if(low<161||low>245||hist[255]+hist[254]+hist[253]<count*.32)continue
    let deep=0,mid=0
    for(let v=0;v<145;v++)deep+=hist[v]
    for(let v=155;v<247;v++)mid+=hist[v]
    if(deep>count*.005||mid<count*.09)continue
    gain[y*cols+x]=Math.min(4,148/(255-low))
    faint++
  }
  if(faint<10||normal<6)return null
  const connected=gain.some((g,i)=>g>1&&i%cols>=2&&gain[i-1]>1&&gain[i-2]>1)
  if(!connected)return null
  const out=Buffer.from(pixels)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const a=Math.max(0,x/step-.5),b=Math.max(0,y/step-.5)
    const c=Math.floor(a),r=Math.floor(b),u=a-c,v=b-r
    const i=r*cols+c,j=c+1<cols?i+1:i,k=r+1<rows?cols:0
    const g=((1-u)*gain[i]+u*gain[j])*(1-v)+((1-u)*gain[i+k]+u*gain[j+k])*v
    const pos=y*w+x
    out[pos]=Math.max(0,255-Math.round((255-pixels[pos])*g))
  }
  return {pixels:out,w,h}
}

// 仅当多个文字行支持同一弧度时沿列平移。扩展画布保留首尾内容。
export function straightenRows({pixels,w,h}){
  if(Math.min(w,h)<240)return null
  const stride=Math.max(2,Math.floor(w/420)),points=[]
  const shape=x=>(2*x/(w-1)-1)**2
  const bands=new Set()
  for(let y=0;y<h;y+=stride)for(let x=0;x<w;x+=stride){
    if(pixels[y*w+x]<155){
      points.push([shape(x),y,x-(w-1)/2])
      bands.add(Math.floor(6*y/h))
    }
  }
  if(points.length<300||bands.size<3||points.length*stride*stride>w*h*.2)return null
  const limit=Math.floor(Math.min(.15*h,.12*w)),bin=Math.max(2,Math.round(h/380))
  function score(offset,slope=0){
    const rows=new Uint32Array(h+2*w+1)
    let sum=0
    for(const [f,y,dx] of points){
      const row=Math.floor((y+w-offset*f-slope*dx)/bin)
      sum+=2*rows[row]+1
      rows[row]++
    }
    return sum
  }
  const zero=score(0)
  let best=zero,offset=0
  for(let i=-20;i<=20;i++){
    const delta=Math.round(i*limit/20),value=score(delta)
    if(value>best){best=value;offset=delta}
  }
  if(best<zero*1.24||Math.abs(offset)<.022*h||Math.abs(offset)===limit)return null
  // 左对齐短行的单侧弧线可能近似直线。弧线没有明显胜过整体倾斜时先走纠偏。
  for(let half=-24;half<=24;half++){
    if(score(0,Math.tan(half*Math.PI/360))*1.08>=best)return null
  }
  const height=h+Math.abs(offset),out=Buffer.alloc(w*height,255)
  for(let x=0;x<w;x++){
    const shift=Math.max(offset,0)-Math.round(offset*shape(x))
    for(let y=0;y<h;y++)out[(y+shift)*w+x]=pixels[y*w+x]
  }
  return {pixels:out,w,h:height}
}


// 仅读取本机方向探测的置信度，不记录识别内容。候选差距小则不旋转。
async function direction(sheet,dir){
  if(!probe||Math.min(sheet.w,sheet.h)<96)return null
  const scores=[0,0,0,0],axis=scanAxis(sheet)
  const order=axis===1?[1,3,0,2]:[0,2,1,3]
  try{
    for(const i of order){
      const tsv=await run(probe,['stdin','stdout','-l','eng+chi_sim','--psm','6','tsv'],pgm(turnSheet(sheet,i)),dir,4000)
      let score=0
      for(const line of tsv.toString().split('\n')){
        const fields=line.split('\t')
        if(fields[0]!=='5'||+fields[10]<65)continue
        const chars=fields[11]?.match(/[\p{L}\p{N}]/gu)?.length||0
        score+=Math.min(14,chars)*(+fields[10]/100)**2
      }
      scores[i]=score
      if(axis!==null&&i===order[1]&&Math.max(...scores)>=16&&bestTurn(scores)!==null)
        return bestTurn(scores)
    }
    return bestTurn(scores)
  }catch{return null}
}

// 只缩小字行充足、行距清晰的稀疏大字页。小字、密集页及表格保留工作分辨率。
export function largePrint(sheet){
  const {pixels,w,h}=sheet
  if(w<1350||h<700)return false
  let lines=0,height=0,gap=0
  for(let y=0;y<=h;y++){
    let count=0
    if(y<h)for(let x=0;x<w;x++)if(pixels[y*w+x]<221)count++
    if(count>=3){
      if(!height&&lines&&gap<12)return false
      height++;gap=0
    }else{
      if(height){
        if(height<38||height>112)return false
        lines++;height=0
      }
      gap++
    }
  }
  return lines>=3&&lines<=12
}


async function orientScan(raw,dir,table){
  const original=scanPixels(raw),flat=flattenSheet(original)
  const page=flat||original,turn=await direction(thumbnail(page),dir)
  // 未能确认纸面有可读文字时，保留完整画面，避免裁去外围信息。
  if(flat&&turn===null)return {uncertain:true}
  const upright=turnSheet(page,turn)
  const bright=recoverLight(upright)
  const curve=turn===null?null:straightenRows(bright||upright)
  const sheet=curve||bright||upright
  const fine=curve?null:prepareScan(pgm(sheet))
  if(!table&&!fine&&turn!==null&&largePrint(sheet)){
    const small=thumbnail(sheet)
    return {bright:!!bright,curve:!!curve,flat:!!flat,turn,png:grayPng(small.pixels,small.w,small.h)}
  }
  if(!flat&&!turn&&!fine&&!bright&&!curve)return {uncertain:turn===null}
  return {...fine,bright:!!bright,curve:!!curve,png:fine?.png||grayPng(sheet.pixels,sheet.w,sheet.h),flat:!!flat,turn,uncertain:turn===null}
}


// 只有整页单幅低分辨率扫描才平滑放大后的阶梯边缘。原页和取样坐标保持不变。
export function scanDensity(list,page){
  const items=list.split('\n').map(line=>line.trim().split(/\s+/)).filter(row=>+row[0]===page&&row[2]==='image')
  if(items.length!==1)return 0
  const row=items[0],w=+row[3],h=+row[4],x=+row[12],y=+row[13]
  if(!(x>=30&&y>=30&&x<=115&&y<=115&&w/x>=4&&h/y>=4&&Math.max(w,h)<=1300))return 0
  return Math.max(w,h)
}

export function softenSteps({pixels,w,h},native){
  if(!(native>0&&native<Math.max(w,h)*.72)||pixels.length!==w*h)return null
  const out=Buffer.from(pixels)
  // 低通平滑后补回笔画局部反差。平坦背景不改变，避免压掉淡字。
  const temp=Buffer.from(pixels)
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x
    temp[i]=(pixels[i-1]+pixels[i]*2+pixels[i+1]+2)>>2
  }
  for(let y=3;y<h-3;y++)for(let x=3;x<w-3;x++){
    const i=y*w+x,v=(temp[i-w]+temp[i]*2+temp[i+w])/4
    const surround=(temp[i-3]+temp[i+3]+temp[i-3*w]+temp[i+3*w])/4
    out[i]=Math.max(0,Math.min(255,Math.round(v+.28*(v-surround))))
  }
  return {pixels:out,w,h}
}

// 仅缩掉四周连续空白，给小字更多识别面积。坐标和页脚复读仍使用整页。
export function trimScanSpace({pixels,w,h}){
  let x0=w,x1=-1,y0=h,y1=-1
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pixels[y*w+x]<225){
    x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
  }
  const pad=Math.ceil(Math.max(w,h)*.02)
  if(x1-x0<w*.6||y1-y0<h*.6||Math.min(x0,y0,w-1-x1,h-1-y1)<pad)return null
  const width=x1-x0+1+2*pad,height=y1-y0+1+2*pad
  const out=Buffer.alloc(width*height)
  for(let y=0;y<height;y++){
    const start=(y+y0-pad)*w+x0-pad
    pixels.copy(out,y*width,start,start+width)
  }
  return {pixels:out,w:width,h:height}
}

async function scanInput(dir,format,bytes,page,image,table){
  if(format==='pdf'){
    const args=['-f',String(page),'-l',String(page),'-singlefile','-scale-to','1600','-gray','-',join(dir,'scan')]
    await run(raster,args,bytes,dir)
    const raw=await readFile(join(dir,'scan.pgm'))
    const sheet=scanPixels(raw),features=pageFeatures(sheet)
    let native=0
    if(pdfImages&&!table&&!features.table){
      try{
        const list=await run(pdfImages,['-f',String(page),'-l',String(page),'-list','-'],bytes,dir,8000)
        native=scanDensity(list.toString(),page)
      }catch{ /* 旧版工具仍按常规路径识别 */ }
    }
    const enhanced=softenSteps(sheet,native)
    const improved=enhanced&&native<650?trimScanSpace(enhanced)||enhanced:enhanced
    const scan=await orientScan(improved?pgm(improved):raw,dir,table||features.table)
    if(improved&&!scan.png&&!scan.uncertain)scan.png=grayPng(improved.pixels,improved.w,improved.h)
    return {...scan,...features,low:!!native}
  }
  if(process.platform==='darwin'&&existsSync('/usr/bin/sips')){
    const target=join(dir,'scan.bmp')
    await run('/usr/bin/sips',['-s','format','bmp','-Z','1600',image,'--out',target],null,dir,15000)
    const raw=await readFile(target),original=scanPixels(raw)
    const features=pageFeatures(original)
    return {...await orientScan(raw,dir,table||features.table),...features,original}
  }
  return null
}

// 只在正向 PDF 的独立色块上取样，坐标始终对应原页；扫描图不随文字自动外发。
export function pageArt(rgb,w,h,grid){
  const rows=new Uint32Array(h),left=new Int32Array(h).fill(w),right=new Int32Array(h)
  for(let y=0;y<h*.87;y++)for(let x=0;x<w;x++){
    const i=3*(y*w+x)
    if(Math.min(rgb[i],rgb[i+1],rgb[i+2])>232)continue
    rows[y]++
    left[y]=Math.min(left[y],x);right[y]=Math.max(right[y],x)
  }
  const bands=inkBands(rows,3,2)
  const style=(start,end)=>{
    const counts=new Map()
    for(let i=start*w*3;i<(end+1)*w*3;i+=3){
      const r=rgb[i],g=rgb[i+1],b=rgb[i+2]
      if(r+g+b>355||Math.max(r,g,b)-Math.min(r,g,b)<22)continue
      const key=rgb.toString('hex',i,i+3)
      counts.set(key,1+(counts.get(key)||0))
    }
    let ink='222222',best=2
    for(const [key,count] of counts)if(count>best){ink=key;best=count}
    return ink
  }
  if(grid){
    const head=inkBands(rows,w*.5,2)[0]
    if(!head||head.end-head.start<h*.025)return {}
    const y=head.start+Math.round((head.end-head.start)*.25)
    const x=left[y]+Math.round((right[y]-left[y])*.04)
    const fill=rgb.toString('hex',3*(y*w+x),3*(y*w+x+1))
    if(!/^[a-f0-9]{6}$/.test(fill)||Math.min(...Buffer.from(fill,'hex'))<110)return {}
    return {header:{fill,ink:style(head.start,head.end)}}
  }
  const drawings=inkBands(rows,w*.24,3).filter(b=>b.end-b.start>=h*.11&&b.end-b.start<h*.55)
  if(drawings.length>4)return {}
  const pictures=[]
  const textBands=bands.filter(b=>b.end-b.start>3&&!drawings.some(d=>b.start<=d.end&&b.end>=d.start))
  const lineStyles=textBands.length<=300?textBands.map(b=>({
    ink:style(b.start,b.end),size:Math.min(42,Math.max(18,Math.round(1720*(b.end-b.start+1)/h)))
  })):undefined
  if(!drawings.length)return {lineStyles}
  const title=textBands[0]
  let total=0,split=null
  for(const {start,end} of drawings){
    const columns=new Uint32Array(w)
    for(let y=start;y<=end;y++)for(let x=0;x<w;x++){
      const i=3*(y*w+x)
      if(Math.min(rgb[i],rgb[i+1],rgb[i+2])<=232)columns[x]++
    }
    const spans=inkBands(columns,2,Math.floor(w*.045))
    if(!spans.length||spans.length>2)return {}
    if(spans.length===2&&drawings.length===1)split=Math.round((spans[0].end+spans[1].start)/2)
    for(const span of spans){
      const x=span.start,width=span.end-x+1
      if(width<.18*w||width>.95*w||x<3||span.end>=w-3)return {}
      const occupied=new Uint32Array(h)
      for(let y=start;y<=end;y++)for(let j=x;j<=span.end;j++){
        const i=3*(y*w+j)
        if(Math.min(rgb[i],rgb[i+1],rgb[i+2])<=232)occupied[y]++
      }
      const area=inkBands(occupied,width*.12,3)
      if(area.length!==1)return {}
      const top=area[0].start,height=area[0].end-top+1
      if(height<h*.09)return {}
      const out=Buffer.alloc(width*height*3)
      for(let i=0;i<height;i++){
        const pos=((top+i)*w+x)*3
        rgb.copy(out,i*width*3,pos,pos+width*3)
      }
      const png=grayPng(out,width,height,3)
      total+=png.length
      if(png.length>300000||total>600000)return {}
      pictures.push({png:png.toString('base64'),width,height,ratio:width/w,x:x/w,y:top/h,
        before:textBands.filter(b=>b.end<start).length,
        ink:title?style(title.start,title.end):'222222',
        size:title?Math.max(24,Math.min(50,Math.round(1500*(title.end-title.start+1)/h))):24})
    }
  }
  if(pictures.length===1)return {picture:pictures[0],lineStyles}
  // 对称双栏才推断阅读顺序。栏间有文字、行数不符时保留原始文字顺序。
  let columns
  if(split>w*.35&&split<w*.65){
    const groups=[[],[]]
    let headings=0,tail=0
    for(const b of textBands){
      const pair=[]
      for(let side=0;side<2;side++){
        let start=w,end=-1
        const colors=new Map()
        for(let y=b.start;y<=b.end;y++)for(let x=side?split:0;x<(side?w:split);x++){
          const i=(y*w+x)*3
          if(Math.min(rgb[i],rgb[i+1],rgb[i+2])>175)continue
          start=Math.min(start,x);end=Math.max(end,x)
          const c=rgb.toString('hex',i,i+3)
          colors.set(c,1+(colors.get(c)||0))
        }
        if(end-start<10||Math.min(Math.abs(start-split),Math.abs(end-split))<w*.025)break
        const common=[...colors].sort((a,b)=>b[1]-a[1]).slice(0,24)
        const light=c=>Buffer.from(c,'hex').reduce((n,v)=>n+v,0)
        pair.push({ink:common.sort(([a],[b])=>light(a)-light(b))[0][0],
          size:Math.min(36,Math.max(18,Math.round(1720*(b.end-b.start+1)/h)))})
      }
      if(pair.length===2&&!tail)groups[Number(b.start>drawings[0].end)].push(pair)
      else if(!groups[0].length&&b.end<drawings[0].start)headings++
      else if(b.start>drawings[0].end&&groups[1].length)tail++
      else return {pictures}
    }
    if(headings<=2&&groups.every(g=>g.length&&g.length<=20)){
      const top=Math.min(...pictures.map(p=>p.y))
      const below=textBands.find(b=>b.start>drawings[0].end)
      columns={headings,groups,tail,split:Math.round(split*100/w),spacing:pictures.map(p=>({
        before:Math.round(460+16838*(p.y-top)),
        after:Math.round(16838*(below.start/h-p.y-p.height/h))
      }))}
    }
  }
  return {pictures,columns}
}

async function pdfArt(dir,bytes,page,grid){
  const data=await run(raster,['-singlefile','-f',String(page),'-l',String(page),'-scale-to','780','-'],bytes,dir)
  const header=/^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(data.subarray(0,70).toString('ascii'))
  if(!header||data.length-header[0].length!==3*header[1]*header[2])return {}
  return pageArt(data.subarray(header[0].length),+header[1],+header[2],grid)
}


async function recognize(dir,bytes,format,page,table,review=false){
  const image=join(dir,'page.'+(format==='pdf'?'png':format))
  if(format!=='pdf')await writeFile(image,bytes)
  let input=image,enhancement='',boxes=[],features=null
  try{
    const scan=await scanInput(dir,format,bytes,page,image,table)
    features=scan
    if(scan?.table)table=true
    if(scan?.footer&&!scan.flat&&!scan.turn)boxes=scan.footers
    if(!scan||scan.uncertain)enhancement='方向待核对'
    if(scan?.png){
      const target=join(dir,'normalized.png')
      await writeFile(target,scan.png,{flag:'wx',mode:0o600})
      input=target
      enhancement=[scan.bright&&'已增强淡字，请核对反光处',scan.curve&&'已拉直弯曲行',scan.flat&&"已校正透视",scan.turn&&(scan.turn===2?"已纠正倒置":"已纠正侧转"),enhancement,scan.angle?'已纠偏 '+Math.abs(scan.angle)+'°':'',scan.enhance?'已增强对比度':''].filter(Boolean).join(' · ')
    }
  }catch{ enhancement='原图识别，请核对方向' }
  if(input===image&&format==='pdf'){
    await run(raster,['-f',String(page),'-l',String(page),'-singlefile','-scale-to','1600','-png','-',join(dir,'page')],bytes,dir)
    if(!existsSync(image))throw Error()
  }
  const output=await run(engine,['--jinja','-m',model,'--mmproj',vision,'--image',input,'--no-warmup','--temp','0',
    '-c','4096','-n','1600','-p',table?'Table Recognition:':'OCR:'],null,dir,120000)
  const text=output.toString('utf8').trim()
  if(!text||text.length>10000)throw Error()
  const grid=table?scanGrid(text):null
  const body=table?tableText(text):text
  if(grid){
    if(features?.widths?.length===grid.width&&features.heights?.length===grid.rows.length)grid.heights=features.heights
    grid.borderless=!!features?.borderless
    if(features?.widths?.length===grid.width)grid.widths=features.widths
  }
  const found=[]
  if(probe)for(const box of boxes){
    try{
      const result=await readFooter(dir,bytes,page,box,features.original)
      if(result)found.push(result)
    }catch{ /* 其他页脚仍可独立复读 */ }
  }

  if(features?.low)enhancement=['低清扫描，请核对小字',enhancement].filter(Boolean).join(' · ')
  const note=boxes.length?(found.length===boxes.length?'页脚需核对':'请检查小字页脚'):''
  const variants={},weak=[]
  const key=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  const original=body.split('\n')
  const extra=found.filter(value=>{
    if(review||key(value).length<8)return true
    let i=original.findLastIndex(v=>!v.includes('\t')&&key(value)===key(v))
    if(i<0&&found.length===1)i=footerVariant(original,value)
    if(i<0&&features?.low&&found.length===1){
      i=lowFooter(original,value)
      if(i>=0)weak.push(i)
    }
    if(i<0)return true
    if(value.replace(/\s/g,'')!==original[i].replace(/\s/g,''))variants[i]=value
    return false
  })
  const content=footerResult(body,extra.join('\n'))
  let art={}
  if(!review&&format==='pdf'&&!features?.turn&&!features?.flat){
    try{art=await pdfArt(dir,bytes,page,grid)}catch{ /* 取样失败仍可核对文字 */ }
  }
  if(grid&&art.header)grid.header=art.header
  const lines=content.split('\n')
  const footerLines=Object.keys(variants).map(Number)
  for(const value of found){
    const match=key(value)
    if(match.length<3)continue
    for(let i=lines.length-1;i>=0;i--){
      if(!lines[i].includes('\t')&&key(lines[i])===match&&!footerLines.includes(i))footerLines.push(i)
    }
  }
  const marker=lines.indexOf('〔页脚候选，需核对〕')
  if(marker>=0)for(let i=marker+1;i<lines.length;i++)if(lines[i]&&!footerLines.includes(i))footerLines.push(i)
  return {text:content,grid,variants,weak,lineStyles:art.lineStyles,picture:art.picture,pictures:art.pictures,columns:art.columns,footerLines:footerLines.sort((a,b)=>a-b),enhancement:[enhancement,table&&!grid?'表格结构待核对':'',note].filter(Boolean).join(' · ')}
}

// PDF 有文字层也可能缺字。对照中文位置和实际灰度像素，排除大面积空白。
export function missingInk(xml,bitmap){
  const dims=/<page width="([\d.]+)" height="([\d.]+)"/.exec(xml)
  const header=/^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(bitmap.subarray(0,64).toString('ascii'))
  if(!dims||!header)return false
  const [,w,h]=header.map(Number),offset=header[0].length
  if(!w||!h||w*h>bitmap.length-offset)return false
  let total=0,blank=0
  for(const match of xml.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]+)<\/word>/g)){
    if(!/[\u3400-\u9fff]/.test(match[5]))continue
    const x=Math.max(0,Math.floor(match[1]*w/dims[1])),y=Math.max(0,Math.floor(match[2]*h/dims[2]))
    const x2=Math.min(w,Math.ceil(match[3]*w/dims[1])),y2=Math.min(h,Math.ceil(match[4]*h/dims[2]))
    if(x2-x<4||y2-y<4)continue
    let ink=0
    for(let row=y;row<y2&&ink<3;row++)for(let col=x;col<x2&&ink<3;col++)
      if(bitmap[offset+row*w+col]<220)ink++
    if(ink<3)blank++
    if(++total>=100)break
  }
  return total>=4&&blank>total/2
}

const info=tool('pdfinfo')
export async function maskPdf(bytes,pages,masks){
  if(!python||!info||!pdf||!raster||!matches(bytes,'pdf'))throw Error('缺少 PDF 脱敏工具，未生成副本。')
  const dir=await mkdtemp(join(tmpdir(),'court-mask-'))
  try{
    await writeFile(join(dir,'source.pdf'),bytes,{flag:'wx',mode:0o600})
    const result=await run(python,['-I','-S',word,'redact'],Buffer.from(JSON.stringify({pages,masks,raster,info})),dir,150000)
    if(!matches(result,'pdf'))throw Error()
    const summary=(await run(info,['-'],result,dir)).toString()
    if(Number(/^Pages:\s+(\d+)/m.exec(summary)?.[1])!==pages)throw Error()
    const text=await run(pdf,['-','-'],result,dir)
    if(text.toString().trim())throw Error()
    return result
  }catch{throw Error('脱敏或复核失败，未下载原件。请检查页面尺寸或拆分大文件。')}
  finally{await rm(dir,{recursive:true,force:true})}
}

// OCR 原文仅在本地进程内分析，不写入响应或台账。
export async function inspectScan(bytes,page){
  if(!engine||!raster||!python||!existsSync(model)||!existsSync(vision))
    throw Error('本机 OCR 不可用，请人工核对。')
  if(!matches(bytes,'pdf')||!Number.isSafeInteger(page)||page<1||page>200)throw Error('请核对页码')
  if(active)throw Error('文档处理中，请稍后重试。')
  active=true
  let dir
  try{
    dir=await mkdtemp(join(tmpdir(),'court-scan-'))
    const {text,enhancement}=await recognize(dir,bytes,'pdf',page,false,true)
    const risks=await run(python,['-I','-S',word,'scan-risks'],Buffer.from(text),dir)
    return {page,kinds:JSON.parse(risks.toString()),enhancement}
  }catch{throw Error('本机识别未完成，请人工核对。')}
  finally{active=false;if(dir)await rm(dir,{recursive:true,force:true})}
}


// 图片与文字分开判定，避免把带页码的扫描页误作纯文字页。
const pdfImages=tool('pdfimages')
export async function inspectPdf(bytes){
  if(!python||!pdf||!info||!raster||!pdfImages||!matches(bytes,'pdf'))return null
  const dir=await mkdtemp(join(tmpdir(),'court-pdf-'))
  try{
    const summary=(await run(info,['-'],bytes,dir,12000)).toString()
    const pages=Number(/^Pages:\s+(\d+)/m.exec(summary)?.[1])
    if(!Number.isSafeInteger(pages)||pages<1||pages>200||/^Encrypted:\s+yes/m.test(summary))return null
    const layout=(await run(pdf,['-bbox-layout','-enc','UTF-8','-','-'],bytes,dir,15000)).toString()
    const list=(await run(pdfImages,['-list','-'],bytes,dir,15000)).toString()
    if(!/^\s*page\s+num\s+type/im.test(list))return null
    const images=[...new Set([...list.matchAll(/^\s*(\d+)\s+\d+\s+\S+/gm)].map(m=>Number(m[1])))]
    const payload=Buffer.from(JSON.stringify({pages,images,layout}))
    const found=JSON.parse((await run(python,['-I','-S',word,'pdf-review'],payload,dir,15000)).toString())
    return Array.isArray(found)?found:null
  }catch{return null}
  finally{await rm(dir,{recursive:true,force:true})}
}


async function officeFonts(dir){
    if(process.platform==='darwin')await writeFile(join(dir,'fonts.conf'),
      '<fontconfig><dir>/System/Library/Fonts</dir><dir>/Library/Fonts</dir><cachedir>~/.cache/fonts</cachedir><alias><family>sans-serif</family><prefer><family>Hiragino Sans GB</family><family>Arial Unicode MS</family></prefer></alias></fontconfig>')
}

// 预览只在本机临时目录生成，浏览器持有 PDF，翻页不重复运行 Office。
async function previewPage(dir,bytes,format,page,locate){
  let pdfBytes=bytes
  if(format==='docx'){
    const verified=await run(python,['-I','-S',word,'preview'],bytes,dir)
    await officeFonts(dir)
    const source=join(dir,'review.docx')
    await writeFile(source,verified,{flag:'wx'})
    await run(office,['-env:UserInstallation='+pathToFileURL(join(dir,'profile')).href,
      '--headless','--norestore','--nologo','--nodefault','--convert-to','pdf','--outdir',dir,source],null,dir)
    pdfBytes=await readFile(join(dir,'review.pdf'))
    if(pdfBytes.length>5000000||!matches(pdfBytes,'pdf'))throw Error()
  }
  const summary=await run(info,['-'],pdfBytes,dir)
  const pages=Number(/^Pages:\s+(\d+)/m.exec(summary.toString())?.[1])
  if(!Number.isSafeInteger(pages)||page>pages||pages>5000)throw Error()
  if(pdf){
    const range=['-f',String(page),'-l',String(page)]
    const bbox=await run(pdf,['-bbox',...range,'-','-'],pdfBytes,dir)
    if(/[一-鿿]/.test(bbox.toString())){
      const bitmap=await run(raster,[...range,'-scale-to','960','-singlefile','-gray','-'],pdfBytes,dir)
      if(missingInk(bbox.toString(),bitmap))throw Error('预览可能缺少中文字体，请下载原文件核对。')
    }
  }
  const image=await run(raster,['-f',String(page),'-l',String(page),'-scale-to','1500','-singlefile','-jpeg','-'],pdfBytes,dir)
  if(!matches(image,'jpg'))throw Error()
  // 文字坐标只用于主动发起的修订定位。超限或无文字层时保留普通预览。
  let boxes
  if(locate&&pdf&&pages<=300){
    try{boxes=(await run(pdf,['-bbox','-','-'],pdfBytes,dir,12000)).toString()}catch{}
  }
  return {boxes,pages,page,image:image.toString('base64'),...(format==='docx'?{pdf:pdfBytes.toString('base64')}:{})}
}

// 仅接收后台已经按签收版本核验的文件，不扩大浏览器上传限制。
export async function registeredPdfPage(bytes,page){
  if(!info||!raster||!pdf||!matches(bytes,'pdf')||bytes.length>10000000||
     !Number.isSafeInteger(page)||page<1||page>200)throw Error('无法预览此页，请核对原件。')
  if(active)throw Error('当前正在处理另一份文档，请稍后重试。')
  active=true
  let dir
  try{
    dir=await mkdtemp(join(tmpdir(),'court-page-'))
    return await previewPage(dir,bytes,'pdf',page,false)
  }catch{throw Error('原页预览失败，请核对原件。')}
  finally{active=false;if(dir)await rm(dir,{recursive:true,force:true})}
}

// 同题页用标题后的正文定位；只有唯一匹配且顺序不冲突才跳转。
export function rebuiltPages(text,extracted){
  const compact=s=>s.normalize('NFC').replace(/\s/g,'')
  const pages=extracted.split('\f').map(compact)
  const marks=[...text.matchAll(/^【第 (\d+) 页】\n/gm)]
  if(marks.length>10||pages.length>301)return {}
  const source=marks.map((m,i)=>{
    const section=text.slice(m.index+m[0].length,marks[i+1]?.index).trim()
    const [title,...body]=section.split('\n')
    return {id:m[1],title:compact(title),body:compact(body.join('').split('〔页脚候选')[0]).slice(0,96)}
  })
  const candidates=[]
  for(const item of source){
    const {id,title,body}=item
    if(title.length<2)continue
    const prefix=title.slice(0,80)
    const hits=pages.flatMap((page,k)=>page.startsWith(prefix)?[k]:[])
    const peers=source.filter(s=>s.title.startsWith(prefix))
    if(!hits.length)continue
    if(title.length>=5&&hits.length===1&&peers.length===1){
      candidates.push([id,hits[0]+1]);continue
    }
    if(body.length<8||title.length>80)continue
    // 不依靠命中次序猜测同名标题。排版引入的换行可以忽略，正文不相符则保留人工选页。
    const key=title+body
    if(peers.some(s=>s!==item&&(s.title+s.body).startsWith(key)))continue
    const exact=hits.filter(k=>pages[k].startsWith(key))
    if(exact.length===1)candidates.push([id,exact[0]+1])
  }
  return Object.fromEntries(candidates.filter(([id,page],i)=>candidates.every(([other,n],j)=>
    i===j||id!==other&&(i<j?page<n:page>n))))
}

export async function documentJob({action,format,text,bytes,comments=[],scanTables,scanLayout,confirm,locate=false,page=1,table=false}){
  const layout=action==='layout'&&format==='docx'
  const preview=action==='preview'
  if(preview){
    if(!Number.isSafeInteger(page)||page<1||page>5000)throw Error('请核对预览页码')
    if(!info||!raster)throw Error('本机缺少 PDF 分页工具，请下载后核对')
    if(format==='docx'&&(!office||!python))throw Error('本机缺少 LibreOffice 或 Python，请下载后核对')
  }
  const counting=action==='scan-count'&&format==='pdf'
  const ocr=action==='ocr'
  if(!layout&&!counting&&(!(ocr?['jpg','png','pdf']:['docx','pdf']).includes(format)||!['read','write','ocr','preview'].includes(action)))throw Error('文件格式不支持')
  if(ocr){
    if(confirm!==true||!Number.isSafeInteger(page)||page<1||page>5000||typeof table!=='boolean')throw Error('请确认本机识别和正确页码')
    if(!engine||!existsSync(model)||!existsSync(vision))throw Error('请检查本机 PaddleOCR-VL-1.8 主模型、视觉投影与 llama-mtmd-cli')
    if(format==='pdf'&&!raster)throw Error('缺少 pdftoppm，请改用单页图片')
  }
  const reading=action==='read'||preview||layout||counting
  if(scanLayout!==undefined&&(!Array.isArray(scanLayout)||!scanLayout.length||scanLayout.length>10||!Array.isArray(scanTables)))throw Error('请重新核对扫描版式')
  if(scanTables!==undefined){
    if(action!=='write'||bytes!==undefined||!Array.isArray(scanTables)||(!scanTables.length&&!scanLayout)||scanTables.length>10||
        !python||format==='pdf'&&!office)throw Error('表格导出需要 Python，PDF 另需本机 LibreOffice。')
  }
  const patching=!reading&&!ocr&&format==='docx'&&bytes!==undefined
  if(!Array.isArray(comments)||comments.length>500||comments.length&&(!patching||JSON.stringify(comments).length>80000))throw Error('批注仅支持原格式 Word，请核对修改数量和长度')
  if(reading||ocr||patching){
    if(typeof bytes!=='string'||bytes.length>7000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(bytes))throw Error('文档为空或超过 5 MB')
    bytes=Buffer.from(bytes,'base64')
    if(bytes.length<5||bytes.length>5_000_000||!matches(bytes,format))throw Error('请核对文件格式和大小')
  }
  if(!reading&&!ocr&&(typeof text!=='string'||!text.trim()||text.length>100000||/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(text)))throw Error('请提供十万字以内的有效正文')
  if(!counting&&!preview&&reading&&format==='pdf'&&!pdf)throw Error('本机缺少 pdftotext，请改用文字摘录')
  if(!preview&&!ocr&&!python&&(format==='docx'||!swift))throw Error('本机缺少 Python 3，请改用文字摘录')
  if(!reading&&!ocr&&format==='pdf'&&!office&&!swift)throw Error('本机缺少 LibreOffice，请先导出 Word')
  if(active)throw Error('有文档正在处理，请稍后重试')
  active=true
  let dir
  try{
    dir=await mkdtemp(join(tmpdir(),'court-doc-'))
    if(counting){
      if(!info)throw Error()
      const summary=(await run(info,['-'],bytes,dir,12000)).toString()
      const pages=Number(/^Pages:\s+(\d+)/m.exec(summary)?.[1])
      if(!Number.isSafeInteger(pages)||pages<1)throw Error()
      return {pages}
    }
    if(preview)return await previewPage(dir,bytes,format,page,locate===true)
    if(ocr)return await recognize(dir,bytes,format,page,table)
    if(layout)return JSON.parse((await run(python,['-I','-S',word,'layout'],bytes,dir)).toString('utf8'))
    if(reading){
      const data=format==='pdf'?await run(pdf,['-enc','UTF-8','-nopgbrk','-','-'],bytes,dir):await run(python,['-I','-S',word,'read'],bytes,dir)
      const content=data.toString('utf8').trim()
      if(!content||content.length>100000)throw Error()
      return {text:content}
    }
    if(patching){
      await writeFile(join(dir,'source.docx'),bytes,{flag:'wx'})
      const result=await run(python,['-I','-S',word,'patch'],Buffer.from(JSON.stringify({text,comments})),dir)
      return {bytes:result.toString('base64'),preserved:true}
    }
    if(format==='pdf'&&swift&&!scanTables){
      const target=join(dir,'draft.pdf')
      await run(swift,[fileURLToPath(new URL('./text-pdf.swift',import.meta.url)),target],Buffer.from(text),dir)
      const output=await readFile(target)
      if(output.length>5000000)throw Error()
      return {bytes:output.toString('base64')}
    }
    const doc=scanTables?
      await run(python,['-I','-S',word,'scan-write'],Buffer.from(JSON.stringify({text,tables:scanTables,layout:scanLayout})),dir):
      await run(python,['-I','-S',word,'write'],Buffer.from(text),dir)
    if(format==='docx')return {bytes:doc.toString('base64')}
    // 只转换程序生成的纯文字稿，原始附件不会交给办公软件。
    if(scanTables)await officeFonts(dir)
    const file=join(dir,'draft.docx')
    await writeFile(file,doc)
    await run(office,['-env:UserInstallation='+pathToFileURL(join(dir,'profile')).href,'--headless','--norestore','--convert-to','pdf','--outdir',dir,file],null,dir)
    const output=await readFile(join(dir,'draft.pdf'))
    if(scanTables&&pdf&&raster&&info&&/[一-鿿]/.test(text)){
      const pages=Number(/^Pages:\s+(\d+)/m.exec((await run(info,['-'],output,dir)).toString())?.[1])
      if(!pages||pages>30)throw Error()
      for(let n=1;n<=pages;n++){
        const range=['-f',String(n),'-l',String(n)]
        const bbox=(await run(pdf,['-bbox',...range,'-','-'],output,dir)).toString()
        if(!/[一-鿿]/.test(bbox))continue
        const image=await run(raster,[...range,'-scale-to','960','-singlefile','-gray','-'],output,dir)
        if(missingInk(bbox,image))throw Error('表格可能缺少中文字体，请使用 Word 导出。')
      }
    }
    if(output.length>5000000||!output.subarray(0,5).equals(Buffer.from('%PDF-')))throw Error()
    let starts
    if(scanLayout&&pdf&&locate===true){
      try{starts=rebuiltPages(text,(await run(pdf,['-layout','-','-'],output,dir)).toString())}catch{ /* 可手动选页 */ }
    }
    return {bytes:output.toString('base64'),...(starts?{starts}:{})}
  }catch(error){
    if(preview&&error.message==='预览可能缺少中文字体，请下载原文件核对。')throw error
    if(preview)throw Error('无法生成该页预览。请检查文件结构和页码，或下载文件核对。')
    if(layout)throw Error('无法安全读取表格或批注，请下载原件核对。')
    if(patching)throw Error('无法保留原格式。请检查表格、标题、制表符、域或修订痕迹，或取消保留格式后生成纯文字稿。')
    if(scanTables&&error.message?.startsWith('表格可能缺少'))throw error
    if(scanTables)throw Error('表格导出未完成，请核对合并关系、行列和本机转换工具。')
    if(ocr)throw Error('本机识别失败，请检查页码、图像、模型兼容性和可用内存。')
    throw Error(reading?'正文无法提取，请检查扫描件、加密、损坏或超长文档。可改用文字摘录。':'生成文档失败，请检查本机工具或缩短正文后重试。')
  }finally{
    active=false
    if(dir)await rm(dir,{recursive:true,force:true})
  }
}
