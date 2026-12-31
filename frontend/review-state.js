    const reviewStore='sansheng.review.1'
    const reviewMemory=new Map()
    function reviewScope(id,file,base){
      return [id,file.index,file.seq,file.hash,base]
    }
    function reviewList(){
      try{
        const items=JSON.parse(window.localStorage.getItem(reviewStore)||'[]')
        return Array.isArray(items)?items.filter(r=>r&&typeof r.key==='string').slice(0,40):[]
      }catch{return []}
    }
    function readReview(key,count){
      const data=reviewMemory.get(key)||reviewList().find(r=>r.key===key)
      const valid=n=>Number.isInteger(n)&&n>=0&&n<count
      const pending={}
      for(const [i,v] of Object.entries(data?.pending||{})){
        if(!valid(Number(i))||!Array.isArray(v?.pages)||!Array.isArray(v.done)||!['增','删'].includes(v.side))continue
        if(!v.pages.length||v.pages.length>300||!v.pages.every((n,j)=>Number.isInteger(n)&&n>0&&n<=300&&(!j||n>v.pages[j-1])))continue
        const done=v.pages.filter(n=>v.done.includes(n))
        if(done.length<v.pages.length)pending[i]={side:v.side,pages:v.pages,done}
      }
      return {key,pending,seen:new Set(Array.isArray(data?.seen)?data.seen.filter(valid):[]),
        last:valid(data?.last)?data.last:-1,side:data?.side==='删'?'删':'增',
        page:Number.isInteger(data?.page)&&data.page>0?data.page:1,temporary:reviewMemory.has(key)}
    }
    function missingPages(record){
      return record?record.pages.filter(n=>!record.done.includes(n)):[]
    }
    function saveReview(key,count,index,side,page,seen,pages){
      const next=readReview(key,count)
      if(pages){
        if(!pages.includes(page))return
        if(!next.seen.has(index)){
          const prior=next.pending[index]
          const done=prior?.side===side&&prior.pages.join()===pages.join()?prior.done:[]
          if(!done.includes(page))done.push(page)
          next.pending[index]={side,pages,done}
          seen=done.length===pages.length
        }
      }
      if(!pages||seen)delete next.pending[index]
      if(seen)next.seen.add(index)
      else next.seen.delete(index)
      const row={key,pending:next.pending,seen:[...next.seen],last:index,side,page}
      try{
        const rest=reviewList().filter(r=>r.key!==key).slice(0,39)
        window.localStorage.setItem(reviewStore,JSON.stringify([row,...rest]))
        reviewMemory.delete(key)
      }catch{
        reviewMemory.set(key,row)
        if(reviewMemory.size>40)reviewMemory.delete(reviewMemory.keys().next().value)
      }
      window.dispatchEvent(new Event(reviewStore))
    }
    function nextUnread(count,{last,seen,pending}){
      if(pending?.[last]&&!seen.has(last))return last
      for(let j=1;j<=count;j++){
        const i=(last+j)%count
        if(!seen.has(i))return i
      }
      return -1
    }
    function useReview(scope,before,after,count){
      const key=React.useMemo(()=>flowHash(['pages-v2',scope,before,after]),[scope,before,after])
      const [state,set]=React.useState(()=>readReview(key,count))
      React.useLayoutEffect(()=>{
        const refresh=()=>set(readReview(key,count))
        refresh()
        window.addEventListener(reviewStore,refresh)
        window.addEventListener('storage',refresh)
        return ()=>{
          window.removeEventListener(reviewStore,refresh)
          window.removeEventListener('storage',refresh)
        }
      },[key,count])
      const value=state.key===key?state:readReview(key,count)
      return {...value,mark:(i,side,page=1,seen=true,pages)=>saveReview(key,count,i,side,page,seen,pages)}
    }
