    // 仅在请求仍属于当前视图时提交游标，防止慢响应覆盖新结果。
    function createListReader(path,field,request){
      let snapshot, serial=0
      return async function read(incremental){
        const ticket=++serial
        const prior=incremental?snapshot:null
        const cursor=prior?.cursor||''
        const url=path+(path.includes('?')?'&':'?')+'cursor='
        let data=await request(url+encodeURIComponent(cursor))
        if(data.unchanged||data.base){
          if(prior&&cursor&&data.unchanged&&data.cursor===cursor)return prior
          let rows
          if(prior&&cursor&&data.base===cursor&&Array.isArray(data.ids)&&Array.isArray(data.changes)){
            const byId=new Map([...prior[field],...data.changes].map(row=>[row.id,row]))
            rows=data.ids.map(id=>byId.get(id))
          }
          if(!rows||rows.some(row=>!row)||!data.cursor){
            data=await request(url)
          }else{
            const {cursor:old,[field]:discard,...header}=prior
            for(const key of data.removed||[])delete header[key]
            data={...header,...data.meta,[field]:rows,cursor:data.cursor}
          }
        }
        if(!Array.isArray(data[field]))throw Error('列表数据不完整，请刷新重试')
        if(ticket===serial)snapshot=data
        return data
      }
    }
