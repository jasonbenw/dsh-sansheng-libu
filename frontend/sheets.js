    // 草稿只随当前页面存活，不在宿主存储中写入业务内容。
    const DraftContext=React.createContext(null)
    function usePaperDraft(initial){
      const {cache,key}=React.useContext(DraftContext)
      const [value,set]=React.useState(()=>cache.has(key)?cache.get(key):initial)
      const dirty=React.useRef(false)
      React.useLayoutEffect(()=>{if(dirty.current)cache.set(key,value)},[value,cache,key])
      return [value,next=>{dirty.current=true;set(next)}]
    }
    const sheetStack=[]
    const positions=new WeakMap()
    function locations(cache){
      if(!positions.has(cache))positions.set(cache,new Map())
      return positions.get(cache)
    }
    function useSheetPosition(ref,cache,key){
      React.useLayoutEffect(()=>{
        const node=ref.current
        const saved=locations(cache)
        node.scrollTop=saved.get(key)||0
        const remember=()=>{
          saved.set(key,node.scrollTop)
          if(saved.size>128)saved.delete(saved.keys().next().value)
        }
        node.addEventListener('scroll',remember)
        return ()=>node.removeEventListener('scroll',remember)
      },[cache,key])
    }
    function useSheetFocus(ref,close,locked=false){
      const current=React.useRef()
      current.current={close,locked}
      React.useLayoutEffect(()=>{
        const node=ref.current, prior=document.activeElement
        sheetStack.push(node)
        node?.querySelector('textarea:not(:disabled),input:not(:disabled),[aria-label="关闭"]')?.focus({preventScroll:true})
        const keep=e=>{
          if(sheetStack.at(-1)!==node||e.isComposing||e.defaultPrevented||document.querySelector('[data-sansheng] dialog[open]'))return
          if(e.key==='Escape'&&current.current.close){
            e.preventDefault()
            if(!current.current.locked)current.current.close()
            return
          }
          if(e.key!=='Tab')return
          const list=Array.from(node.querySelectorAll('a[href],button,input,textarea,select,[tabindex="0"]')).filter(x=>!x.disabled&&x.getClientRects().length)
          if(!list.length)return
          if(!node.contains(document.activeElement)||document.activeElement===(e.shiftKey?list[0]:list.at(-1))){
            e.preventDefault();list[e.shiftKey?list.length-1:0].focus()
          }
        }
        document.addEventListener('keydown',keep)
        return ()=>{sheetStack.splice(sheetStack.indexOf(node),1);document.removeEventListener('keydown',keep);if(prior?.isConnected)prior.focus({preventScroll:true})}
      },[])
    }
    function Modal({ title, onClose, children }) {
      const ref=React.useRef(null)
      const {cache,key,saving}=React.useContext(DraftContext)
      const fields=React.useRef(null)
      useSheetFocus(ref,onClose,saving)
      useSheetPosition(fields,cache,key)
      const [changed,mark]=React.useState(cache.has(key))
      const [discard,confirm]=React.useState(false)
      const content=React.Children.toArray(children)
      const actions=content.pop()
      return h('div',{className:'sh-modal',role:'dialog','aria-modal':true,'aria-label':title,onMouseDown:e=>{if(!saving&&e.target===e.currentTarget)onClose()}},
        h('div',{className:'sh-modal-panel paper-form',ref},
          h('div',{className:'sh-drawer-head'},h('h2',null,title),
            changed&&h('button',{type:'button',disabled:saving,className:'sh-btn',onClick:()=>{
              if(!discard)return confirm(true)
              cache.delete(key);locations(cache).delete(key);onClose()
            }},discard?'确认舍弃':'舍弃草稿'),
            h('button',{className:'sh-btn',disabled:saving,onClick:onClose,'aria-label':'关闭',title:'收起后本页保留草稿'},'×')),
          h('div',{className:'paper-fields',ref:fields,onChange:()=>{mark(true);confirm(false)}},h('fieldset',{disabled:saving},content)),
          h('fieldset',{disabled:saving,className:'paper-actions'},h('small',{role:'status'},saving?'正在提交…':changed?'草稿仅保留在本页':''),actions)))
    }
