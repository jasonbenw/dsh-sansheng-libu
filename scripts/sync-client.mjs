// 宿主直接加载单个 client.js，构建时只替换标记段，保留其余原有代码。
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
const original = readFileSync('client.js','utf8')
let output = original
for(const name of readdirSync('frontend').filter(name=>/\.(js|css)$/.test(name))){
  const file = 'frontend/'+name
  const start = '/* '+file+' */\n'
  const end = '/* end '+file+' */'
  const at = output.indexOf(start)
  const to = output.indexOf(end)
  if(at<0 || to<=at || output.lastIndexOf(start)!==at || output.lastIndexOf(end)!==to)
    throw Error('请检查入口标记 '+file)
  output = output.slice(0,at+start.length)+readFileSync(file,'utf8')+output.slice(to)
}
if(output!==original){
  if(!process.argv.includes('--write'))throw Error('入口与前端模块不一致，请运行 npm run build:client')
  new Function(output)
  writeFileSync('client.js',output)
}
