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
    const child=execFile(binary,args,{timeout,killSignal:'SIGKILL',cwd:dir,maxBuffer:args.at(-1)==='patch'?5_000_000:2_000_000,encoding:'buffer',
      env:{PATH:'/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin',HOME:dir,TMPDIR:dir,LANG:'en_US.UTF-8'}},
      (err,out)=>err?reject(err):resolve(out))
    child.stdin.on('error',()=>{})
    child.stdin.end(input)
  })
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

export async function documentJob({action,format,text,bytes,confirm,page=1,table=false}){
  const ocr=action==='ocr'
  if(!(ocr?['jpg','png','pdf']:['docx','pdf']).includes(format)||!['read','write','ocr'].includes(action))throw Error('文件格式不支持')
  if(ocr){
    if(confirm!==true||!Number.isSafeInteger(page)||page<1||page>5000||typeof table!=='boolean')throw Error('请确认本机识别和正确页码')
    if(!engine||!existsSync(model)||!existsSync(vision))throw Error('请检查本机 PaddleOCR-VL-1.8 主模型、视觉投影与 llama-mtmd-cli')
    if(format==='pdf'&&!raster)throw Error('缺少 pdftoppm，请改用单页图片')
  }
  const reading=action==='read'
  const patching=!reading&&!ocr&&format==='docx'&&bytes!==undefined
  if(reading||ocr||patching){
    if(typeof bytes!=='string'||bytes.length>7000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(bytes))throw Error('文档为空或超过 5 MB')
    bytes=Buffer.from(bytes,'base64')
    if(bytes.length<5||bytes.length>5_000_000||!matches(bytes,format))throw Error('请核对文件格式和大小')
  }
  if(!reading&&!ocr&&(typeof text!=='string'||!text.trim()||text.length>100000||/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(text)))throw Error('请提供十万字以内的有效正文')
  if(reading&&format==='pdf'&&!pdf)throw Error('本机缺少 pdftotext，请改用文字摘录')
  if(!ocr&&!python&&(format==='docx'||!swift))throw Error('本机缺少 Python 3，请改用文字摘录')
  if(!reading&&!ocr&&format==='pdf'&&!office&&!swift)throw Error('本机缺少 LibreOffice，请先导出 Word')
  if(active)throw Error('有文档正在处理，请稍后重试')
  active=true
  let dir
  try{
    dir=await mkdtemp(join(tmpdir(),'court-doc-'))
    if(ocr)return await recognize(dir,bytes,format,page,table)
    if(reading){
      const data=format==='pdf'?await run(pdf,['-enc','UTF-8','-nopgbrk','-','-'],bytes,dir):await run(python,['-I','-S',word,'read'],bytes,dir)
      const content=data.toString('utf8').trim()
      if(!content||content.length>100000)throw Error()
      return {text:content}
    }
    if(patching){
      await writeFile(join(dir,'source.docx'),bytes,{flag:'wx'})
      const result=await run(python,['-I','-S',word,'patch'],Buffer.from(text),dir)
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
  }catch{
    if(patching)throw Error('无法保留原格式。请检查段落、制表符、域、外部链接或修订痕迹，或取消保留格式后生成纯文字稿。')
    if(ocr)throw Error('本机识别失败，请检查页码、图像、模型兼容性和可用内存。')
    throw Error(reading?'正文无法提取，请检查扫描件、加密、损坏或超长文档。可改用文字摘录。':'生成文档失败，请检查本机工具或缩短正文后重试。')
  }finally{
    active=false
    if(dir)await rm(dir,{recursive:true,force:true})
  }
}
