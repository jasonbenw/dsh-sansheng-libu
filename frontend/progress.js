    function handlingAdvice(reason,status){
      const text=String(reason||'')
      if(/权限|登录|401|403|认证/.test(text))return '请先核对宿主登录状态和访问权限，再刷新办理记录。'
      if(/文件|原件|附件|签名|路径|摘要/.test(text))return '请先核验本轮成果。缺失或有变动的文件需要重新核对。'
      if(/429|配额|限流|调用上限|额度/.test(text))return '请核对模型额度和调用上限，恢复后再续办。'
      if(/断网|超时|网络|连接|fetch|timeout|502|503|504/i.test(text))return '尚不能确认办理结果。先刷新进度，避免重复提交。'
      if(/模型|400|服务不可用/.test(text))return '请在值房核对模型配置，测试链路后再继续。'
      if(/冲突|过期|另一窗口|版本已/.test(text))return '内容已变化。请先保留草稿，刷新核对最新版本。'
      return ({interrupted:'办理中断。请先核验已完成的成果，再决定是否续办。',stopped:'办理已停止。核对已完成步骤后再决定是否继续。',review:'请核对退回意见和涉及的部门，再提交整改。'})[status]||'请先核对办理记录和已生成的成果，再决定是否重试。'
    }

    function activitySummary(rows){
      const count=rows.filter(r=>r.fresh).length
      const urgent=rows.filter(r=>r.fresh&&(r.task?.blocked||r.task?.status==='review'||r.items.some(e=>
        ['failed','interrupted','council','awaiting-approval','review'].includes(e.status)||e.steps?.some(s=>s.assist?.status==='pending')))).length
      return {count,urgent,label:count?count+' 项新进展'+(urgent?'，其中 '+urgent+' 项需关注':''):''}
    }

    function useProgressAlerts(enabled,report,jump){
      const latest=React.useRef(jump)
      latest.current=jump
      const last=React.useRef(new Map())
      const timer=React.useRef(null)
      const notice=React.useRef(null)
      const size=React.useRef(0)
      React.useEffect(()=>()=>{clearTimeout(timer.current);notice.current?.close?.()},[])
      React.useEffect(()=>{
        if(!enabled){clearTimeout(timer.current);timer.current=null;notice.current?.close?.()}
      },[enabled])
      return React.useCallback((scope,marks,rows)=>{
        const previous=last.current.get(scope)
        last.current.set(scope,marks)
        const summary=activitySummary(rows)
        size.current=summary.count
        report(summary)
        if(!summary.count){notice.current?.close?.();return}
        if(!enabled||!previous||!document.hidden||timer.current!=null)return
        if(!Object.entries(marks).some(([key,m])=>m[1]&&m[0]!==previous[key]?.[0]))return
        timer.current=setTimeout(()=>{
          timer.current=null
          if(!size.current||!document.hidden||window.Notification?.permission!=='granted')return
          try{
            const n=new window.Notification('三省六部',{body:'御案有 '+size.current+' 项新进展，点击核对',tag:'sansheng-progress',silent:true})
            notice.current=n
            n.onclick=()=>{window.focus();latest.current();n.close()}
          }catch{/* 系统拒绝时保留御案未读标记 */}
        },1500)
      },[enabled,report])
    }
