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

async function recognize(dir,bytes,format,page,table){
  const image=join(dir,'page.'+(format==='pdf'?'png':format))
  if(format==='pdf'){
    await run(raster,['-f',String(page),'-l',String(page),'-singlefile','-scale-to','1600','-png','-',join(dir,'page')],bytes,dir)
    if(!existsSync(image))throw Error()
  }else await writeFile(image,bytes)
  const output=await run(engine,['--jinja','-m',model,'--mmproj',vision,'--image',image,'--no-warmup','--temp','0',
    '-c','4096','-n','1600','-p',table?'Table Recognition:':'OCR:'],null,dir,120000)
  const text=output.toString('utf8').trim()
  if(!text||text.length>10000)throw Error()
  return {text:table?tableText(text):text}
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
    const {text}=await recognize(dir,bytes,'pdf',page,false)
    const risks=await run(python,['-I','-S',word,'scan-risks'],Buffer.from(text),dir)
    return {page,kinds:JSON.parse(risks.toString())}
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


// 预览只在本机临时目录生成，浏览器持有 PDF，翻页不重复运行 Office。
async function previewPage(dir,bytes,format,page,locate){
  let pdfBytes=bytes
  if(format==='docx'){
    const verified=await run(python,['-I','-S',word,'preview'],bytes,dir)
    if(process.platform==='darwin')await writeFile(join(dir,'fonts.conf'),
      '<fontconfig><dir>/System/Library/Fonts</dir><dir>/Library/Fonts</dir><cachedir>~/.cache/fonts</cachedir><alias><family>sans-serif</family><prefer><family>Hiragino Sans GB</family><family>Arial Unicode MS</family></prefer></alias></fontconfig>')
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

export async function documentJob({action,format,text,bytes,comments=[],confirm,locate=false,page=1,table=false}){
  const layout=action==='layout'&&format==='docx'
  const preview=action==='preview'
  if(preview){
    if(!Number.isSafeInteger(page)||page<1||page>5000)throw Error('请核对预览页码')
    if(!info||!raster)throw Error('本机缺少 PDF 分页工具，请下载后核对')
    if(format==='docx'&&(!office||!python))throw Error('本机缺少 LibreOffice 或 Python，请下载后核对')
  }
  const ocr=action==='ocr'
  if(!layout&&(!(ocr?['jpg','png','pdf']:['docx','pdf']).includes(format)||!['read','write','ocr','preview'].includes(action)))throw Error('文件格式不支持')
  if(ocr){
    if(confirm!==true||!Number.isSafeInteger(page)||page<1||page>5000||typeof table!=='boolean')throw Error('请确认本机识别和正确页码')
    if(!engine||!existsSync(model)||!existsSync(vision))throw Error('请检查本机 PaddleOCR-VL-1.8 主模型、视觉投影与 llama-mtmd-cli')
    if(format==='pdf'&&!raster)throw Error('缺少 pdftoppm，请改用单页图片')
  }
  const reading=action==='read'||preview||layout
  const patching=!reading&&!ocr&&format==='docx'&&bytes!==undefined
  if(!Array.isArray(comments)||comments.length>500||comments.length&&(!patching||JSON.stringify(comments).length>80000))throw Error('批注仅支持原格式 Word，请核对修改数量和长度')
  if(reading||ocr||patching){
    if(typeof bytes!=='string'||bytes.length>7000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(bytes))throw Error('文档为空或超过 5 MB')
    bytes=Buffer.from(bytes,'base64')
    if(bytes.length<5||bytes.length>5_000_000||!matches(bytes,format))throw Error('请核对文件格式和大小')
  }
  if(!reading&&!ocr&&(typeof text!=='string'||!text.trim()||text.length>100000||/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(text)))throw Error('请提供十万字以内的有效正文')
  if(!preview&&reading&&format==='pdf'&&!pdf)throw Error('本机缺少 pdftotext，请改用文字摘录')
  if(!preview&&!ocr&&!python&&(format==='docx'||!swift))throw Error('本机缺少 Python 3，请改用文字摘录')
  if(!reading&&!ocr&&format==='pdf'&&!office&&!swift)throw Error('本机缺少 LibreOffice，请先导出 Word')
  if(active)throw Error('有文档正在处理，请稍后重试')
  active=true
  let dir
  try{
    dir=await mkdtemp(join(tmpdir(),'court-doc-'))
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
    if(format==='pdf'&&swift){
      const target=join(dir,'draft.pdf')
      await run(swift,[fileURLToPath(new URL('./text-pdf.swift',import.meta.url)),target],Buffer.from(text),dir)
      const output=await readFile(target)
      if(output.length>5000000)throw Error()
      return {bytes:output.toString('base64')}
    }
    const doc=await run(python,['-I','-S',word,'write'],Buffer.from(text),dir)
    if(format==='docx')return {bytes:doc.toString('base64')}
    // 只转换程序生成的纯文字稿，原始附件不会交给办公软件。
    const file=join(dir,'draft.docx')
    await writeFile(file,doc)
    await run(office,['-env:UserInstallation='+pathToFileURL(join(dir,'profile')).href,'--headless','--norestore','--convert-to','pdf','--outdir',dir,file],null,dir)
    const output=await readFile(join(dir,'draft.pdf'))
    if(output.length>5000000||!output.subarray(0,5).equals(Buffer.from('%PDF-')))throw Error()
    return {bytes:output.toString('base64')}
  }catch(error){
    if(preview&&error.message==='预览可能缺少中文字体，请下载原文件核对。')throw error
    if(preview)throw Error('无法生成该页预览。请检查文件结构和页码，或下载文件核对。')
    if(layout)throw Error('无法安全读取表格或批注，请下载原件核对。')
    if(patching)throw Error('无法保留原格式。请检查表格、标题、制表符、域或修订痕迹，或取消保留格式后生成纯文字稿。')
    if(ocr)throw Error('本机识别失败，请检查页码、图像、模型兼容性和可用内存。')
    throw Error(reading?'正文无法提取，请检查扫描件、加密、损坏或超长文档。可改用文字摘录。':'生成文档失败，请检查本机工具或缩短正文后重试。')
  }finally{
    active=false
    if(dir)await rm(dir,{recursive:true,force:true})
  }
}
