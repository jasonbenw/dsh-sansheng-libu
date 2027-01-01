    function TaskDrawer({ drafts,task, project,viewEdict, onClose, onChanged, notify }) {
      const [busy, setBusy] = React.useState(false)
      const close=()=>{if(!busy)onClose()}
      const workKey=JSON.stringify(['task',task.projectId,task.id])
      const viewKey=workKey+':'+task.status+':view'
      const [view,chooseView]=React.useState(()=>locations(drafts).get(viewKey)||(['review','done'].includes(task.status)||task.deliverables?.length||task.result?'results':'work'))
      React.useLayoutEffect(()=>{locations(drafts).set(viewKey,view)},[viewKey,view,drafts])
      const initial=React.useRef(drafts.get(workKey)).current
      const [result, setResult] = React.useState(initial?.base===(task.result||'')?initial.result:task.result||'')
      const casePanel=React.useRef(null)
      useSheetFocus(casePanel,onClose,busy)
      const pages=React.useRef(null)
      useSheetPosition(pages,drafts,workKey+view)
      const [deliverable, setDeliverable] = React.useState(initial?.deliverable||{ title: '', kind: 'document', content: '' })
      const [pendingFiles, setPendingFiles] = React.useState(initial?.pendingFiles||[])
      const [comment, setComment] = React.useState(initial?.comment||'')
      const hasDraft=!!(comment||deliverable.title||deliverable.content||pendingFiles.length||result!==(task.result||''))
      React.useLayoutEffect(()=>{
        if(hasDraft)drafts.set(workKey,{base:task.result||'',result,comment,deliverable,pendingFiles})
        else drafts.delete(workKey)
      },[workKey,hasDraft,drafts,task.result,result,comment,deliverable,pendingFiles])

      const [issue,setIssue]=React.useState('')
      const act=async fn=>{
        if(busy)return
        setBusy(true);setIssue('')
        let submitted=false
        try { await fn();submitted=true;await onChanged() }
        catch(error){
          pages.current?.scrollTo?.(0,0)
          setIssue(submitted?'操作已提交，请刷新查看最新结果。':handlingAdvice(error.message))
          if(!submitted)notify(error.message,true)
        }finally{setBusy(false)}
      }
      const removeDeliverableFile = (deliverable, file, fileIndex) => act(async () => {
        if (file.path) await api('/attachment/delete', { relativePath: file.path })
        await api('/task/deliverable/remove-file', {
          id: task.id, deliverableId: deliverable.id, filePath: file.path, fileIndex,
        })
        notify('附件已删除')
      })
      const addDeliverable = () => act(async () => {
        const uploaded = []
        for (const file of pendingFiles) {
          const saved = await uploadFile(file, 'deliverable', task.id)
          uploaded.push({ name: saved.name, path: saved.relativePath, mime: saved.mime, size: saved.size })
        }
        await api('/task/deliverable', { id: task.id, ...deliverable, files: uploaded })
        setDeliverable({ title: '', kind: 'document', content: '' })
        setPendingFiles([]);chooseView('results')
      })
      const submitReview = () => act(async () => { await api('/task/update', { id: task.id, status: 'review', result });chooseView('results') })
      const accept = () => {
        if((casePanel.current?.querySelector('.draft-state,.draft-resume')||hasDraft)&&
           !window.confirm('尚有暂存修改。验收仅针对已登记成果，未提交的修改不会纳入。继续验收？'))return
        return act(async () => { await api('/task/update', { id: task.id, status: 'done' }) })
      }
      const dispatch = () => act(async () => { await api('/task/dispatch', { id: task.id, department: task.department }) })
      const saveText=async(label,documentId,fileRef,draft,original)=>{
        if(busy||task.status==='done'||task.dispatch?.edictId)throw Error('当前工作包不能直接登记修订，请另办。')
        if(draft.trim().length<2||draft.length>100000)throw Error('修订正文需为 2 至 100000 字。')
        const title=('修订稿 · '+label.replace(/^修订稿 · /,'')).slice(0,200)
        const ref=JSON.stringify({类型:'正文修订',工作包:task.id,交付记录:documentId||null,原文件:fileRef||null,原文标识:flowHash(original),来源:label.slice(0,200)})
        if(ref.length>1000)throw Error('来源名称太长，无法完整关联，请导出后登记。')
        setBusy(true)
        try{
          await api('/task/deliverable',{id:task.id,kind:'document',title,content:draft,ref})
          try{await onChanged();notify('修订正文已另存为交付记录，原件保留。')}
          catch{notify('已登记修订正文，列表刷新失败。请重新查看，勿重复登记。',true)}
        }finally{setBusy(false)}
      }
      const kindLabel={document:'文档',plan:'计划',report:'报告',code:'代码',test:'测试',meeting:'会议纪要',file:'文件',image:'图片',audio:'音频',other:'其他'}
      const sections=[['results','办理成果'],['work','执行与回奏'],['add','登记交付'],['ledger','办理记录']]
      const tab=(id,content)=>h('section',{hidden:view!==id,'data-task-view':id},content)
      return h('div',{className:'sh-drawer task-case',role:'dialog','aria-modal':true,'aria-label':task.title,onMouseDown:e=>{if(e.target===e.currentTarget)close()}},
        h('div',{className:'sh-drawer-panel sh-record','data-verdict':task.status==='review'?'pending':task.status==='done'?'done':'',ref:casePanel},
          h('header',{className:'sh-progress-head'},
            h('button',{className:'sh-btn',disabled:busy,onClick:close,'aria-label':'关闭'},'收起'),
            h('strong',null,STATUS_LABELS[task.status]||'工作包'),
            hasDraft&&h('small',{role:'status'},'本页保留未提交草稿'),
            view==='results'&&task.status==='review'&&h('button',{className:'sh-btn primary',disabled:busy,onClick:accept},'验收通过')),
          h('div',{className:'case-heading'},h('h2',null,task.title),
            h('small',null,[project?.title,ROLE_NAMES[task.department]||task.department].filter(Boolean).join(' · '))),
          h('div',{className:'jg-proceedings'},
            h('div',{className:'sh-tools',role:'group','aria-label':'办理视图'},sections.map(([id,label])=>
              h('button',{key:id,'data-view':id,'aria-pressed':view===id,disabled:busy,onClick:()=>chooseView(id)},label))),
            h('div',{ref:pages,className:'case-pages'},
            issue&&h('div',{role:'alert',className:'case-problem'},
              h('span',null,issue),
              h('button',{className:'sh-btn',disabled:busy,onClick:async()=>{
                try{await onChanged();setIssue('')}catch{setIssue('暂时无法刷新，稍后再核对进度。')}
              }},'核对进度')),
            tab('results',h('div',{className:'sh-result-body'},
              !task.result&&!task.deliverables?.length&&h('p',null,'暂无成果，可在执行与回奏中填写结果，或登记交付文件。'),
              h(TaskSave.Provider,{value:task.status==='done'||task.dispatch?.edictId?null:{saveText,busy}},
                h(TaskOutcome,{task,input:'',remove:task.status==='done'?null:removeDeliverableFile})),

              h(Ceremony,{item:{status:task.status,sourceTaskId:task.id}}))),
            tab('work',h(React.Fragment,null,
          h('div',{className:'sh-actions'},
            h('button',{className:'sh-btn',disabled:busy || !project || project.review?.status!=='approved' || ['review','done'].includes(task.status) || !!task.blocked,
              onClick:()=>act(async()=>{
                if(task.dispatch?.edictId && !window.confirm('重新转办后旧奏折保留历史，不能再回写。继续吗？')) return
                const res=await api('/libu/from-task',{taskId:task.id})
                viewEdict(res.edict.id)
                notify('已转至朝堂，等待确认执行')
              })},'转编码编排'),
            task.dispatch?.edictId&&h('button',{className:'sh-btn',onClick:()=>viewEdict(task.dispatch.edictId)},'查看关联奏折'),
            h('span',{className:'sh-muted'},project?.review?.status!=='approved'?'项目准奏后可转办':(task.edictHistory||[]).join(' → '))),
          h('div', { className: 'sh-grid' },
            h('div', { className: 'sh-panel' }, h('h2', null, '任务说明'), h('div', { className: 'sh-pre' }, task.description || '暂无说明'), h('h3', { style: { fontSize: '13px' } }, '验收标准'), h('div', { className: 'sh-pre' }, task.acceptance || '暂无')),
            h('div', { className: 'sh-panel' }, h('h2', null, '执行与回奏'), h(Field, { label: '结果说明' }, h(Area, { value: result, onChange: setResult })), ),
          ),
            )),
            tab('add',h(React.Fragment,null,
          h('div', { className: 'sh-panel full', style: { marginTop: '14px' } },
            h('h2', null, '登记新交付物'),
            h('div', { className: 'sh-grid' },
              h(Field, { label: '标题' }, h(Text, { value: deliverable.title, onChange: v => setDeliverable(c => ({ ...c, title: v })) })),
              h(Field, { label: '类型' }, h(Select, { value: deliverable.kind, onChange: v => setDeliverable(c => ({ ...c, kind: v })) }, DELIVERABLE_KINDS.map(v => h('option', { key: v, value: v }, kindLabel[v]||v)))),
              h('div', { style: { gridColumn: '1/-1' } },
                h(Field, { label: '正文 / 证据' }, h(Area, { value: deliverable.content, onChange: v => setDeliverable(c => ({ ...c, content: v })), rows: 5 })),
                h('div', { style: { marginTop: '10px' } },
                  h('div', { className: 'sh-label', style: { marginBottom: '6px' } }, '附件'),
                  h(FileUpload, { disabled: busy, onPick: files => setPendingFiles(current => [...current, ...files]) }),
                  pendingFiles.length > 0
                    ? h('div', { className: 'sh-list', style: { marginTop: '8px' } }, pendingFiles.map((file, index) => h('span', { className: 'sh-file-chip', key: `${file.name}-${index}` },
                      h('span', null, '📄'),
                      h('span', null, file.name),
                      h('span', { className: 'sh-muted' }, `${Math.max(1, Math.round(file.size / 1024))}KB`),
                      h('button', { className: 'sh-btn', style: { padding: '1px 6px' }, onClick: () => setPendingFiles(current => current.filter((_, i) => i !== index)) }, '×'),
                    )))
                    : null,
                ),
              ),
            ),
          ),
            )),
            tab('ledger',h(React.Fragment,null,
          h(JointProgress,{task,key:task.id}),
          !!task.history?.length&&h('section',{className:'sh-orchestration'},
            h(Scrolls,{key:task.id,rows:task.history.map((v,i)=>({
              id:'log'+v.at+'-'+i,seal:v.status==='done'?'验收通过':v.status==='review'?officeSeal(v.by):'',name:(STATUS_LABELS[v.status]||'流转')+'第'+(i+1)+'卷',
              text:[v.by,new Date(v.at).toLocaleString(),v.note].filter(Boolean).join('\n'),
              tone:v.status==='done'?'red':v.status==='review'?'purple':v.status==='working'?'blue':'jade'
            }))},h(OriginalSheet,{text:[task.title,task.description].filter(Boolean).join('\n')}))),
          h('div', { className: 'sh-panel full', style: { marginTop: '14px' } }, h('h2', null, '讨论与证据'), h('div', { className: 'sh-list' }, (task.comments || []).map(item => h('div', { className: 'sh-item', key: item.id }, h('h3', null, item.author), h('div', null, item.body)))), h('div', { style: { display: 'flex', gap: '8px', marginTop: '10px' } }, h('div', { style: { flex: 1 } }, h(Text, { value: comment, onChange: setComment, placeholder: '留下评论或待确认事项' })), h('button', { className: 'sh-btn', disabled: busy, onClick: () => act(async () => { await api('/task/comment', { id: task.id, body: comment, author: '项目经理' }); setComment('') }) }, '评论'))),
          h('div', { className: 'sh-panel full', style: { marginTop: '14px' } }, h('h2', null, `流转日志（${(task.history || []).length} 条）`), h('div', { className: 'sh-timeline' }, (task.history || []).map((item, index) => h('div', { className: 'sh-timeline-item', key: `${item.at}-${index}` }, h('div', { className: 'sh-timeline-time' }, new Date(item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), h('span', { className: 'sh-timeline-dot' }), h('div', { className: 'sh-timeline-content' }, h('div', { className: 'who' }, `${item.by} → ${STATUS_LABELS[item.status] || item.status}`), h('div', { className: 'note' }, item.note)))))),
            ))),
            (view==='add'||view==='work')&&h('footer',{className:'case-actions'},view==='add'?
              h('button', { className: 'sh-btn primary case-submit', disabled: busy || deliverable.title.trim().length < 2, onClick: addDeliverable }, '登记交付物'):
              h('div', { className: 'sh-actions' }, h('button', { className: 'sh-btn', disabled: busy || task.status === 'done' || !!task.dispatch?.edictId, onClick: dispatch }, '派给' + (ROLE_NAMES[task.department] || '承办部')), h('button', { className: 'sh-btn primary', disabled: busy || task.status === 'done', onClick: submitReview }, '提交回奏'))))))
    }
