    function ChatDrawer({ state, project, onClose, notify, question, cache }) {
      const pane=React.useRef(null)
      useSheetFocus(pane)
      const draftKey=JSON.stringify(['chat',project?.id,question||''])
      const saved=React.useRef(cache.get(draftKey)).current
      const [mode, setMode] = React.useState(saved?.mode||(!question&&state.config.chatMode === 'slow' ? 'slow' : 'fast'))
      const [text, setText] = React.useState(saved?.text??question??'')
      const [messages, setMessages] = React.useState(saved?.messages||[])
      const [busy, setBusy] = React.useState(false)
      const [recording, setRecording] = React.useState(false)
      const [voiceNote, setVoiceNote] = React.useState('')
      const pendingSend=React.useRef(false)
      const retry=React.useRef(saved?.retry??null)
      const [chatFiles, setChatFiles] = React.useState(saved?.files||[])
      const [chatId, setChatId] = React.useState(saved?.id||'')
      const [history, setHistory] = React.useState([])
      React.useLayoutEffect(()=>{
        const slot=JSON.stringify([draftKey,chatId])
        if(busy)return
        if(text||chatFiles.length){
          cache.set(slot,{text,files:chatFiles,mode,retry:retry.current})
          cache.set(draftKey,{text,files:chatFiles,id:chatId,mode,messages,retry:retry.current})
        }else{cache.delete(slot);cache.delete(draftKey)}
      },[text,chatFiles,chatId,mode,messages,draftKey,cache,busy])
      const resume=id=>{
        const draft=cache.get(JSON.stringify([draftKey,id]))
        setText(draft?.text||'');setChatFiles(draft?.files||[])
        retry.current=draft?.retry??null
        if(draft)setMode(draft.mode)
      }
      const canSwitch=()=>{
        if(!busy&&!recording)return true
        notify('请等待发送或录音完成后切换会话',true);return false
      }
      const [showHistory, setShowHistory] = React.useState(false)
      const [finding,find]=React.useState(false)
      const [term,query]=React.useState('')
      const [position,jump]=React.useState(0)
      const [historyTerm,filterHistory]=React.useState('')
      const needle=term.trim()
      const hits=React.useMemo(()=>{
        if(!needle)return []
        // 按字面值匹配，每条消息定位第一处命中。
        const pattern=new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'iu')
        return messages.flatMap((m,index)=>{
          const match=pattern.exec(m.text||'')
          return match?[{index,start:match.index,end:match.index+match[0].length}]:[]
        })
      },[messages,needle])
      const hit=hits[position]
      const visibleHistory=history.filter(c=>[c.title,c.lastMessage].some(v=>String(v||'').toLowerCase().includes(historyTerm.trim().toLowerCase())))
      const closeFind=()=>{find(false);query('');jump(0)}
      const move=delta=>{if(hits.length)jump(i=>(i+delta+hits.length)%hits.length)}
      const bodyRef = React.useRef(null)
      const matchRef=React.useRef(null)
      React.useLayoutEffect(()=>{
        if(hit&&!showHistory)matchRef.current?.scrollIntoView?.({block:'center'})
      },[hit,showHistory])
      const closeChat=()=>{
        if(recording){stopRecording();return}
        onClose()
      }
      const recorderRef = React.useRef(null)
      const recognitionRef = React.useRef(null)
      const chunksRef = React.useRef([])
      const baseTextRef = React.useRef('')

      React.useEffect(() => {
        const onKey = event => {
          if(event.key!=='Escape'||event.isComposing||event.defaultPrevented||sheetStack.at(-1)!==pane.current||document.querySelector('dialog[open]'))return
          if(showHistory)setShowHistory(false)
          else if(finding)closeFind()
          else closeChat()
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [onClose,showHistory,finding,recording])
      React.useEffect(() => {
        if(!finding&&bodyRef.current)bodyRef.current.scrollTop=bodyRef.current.scrollHeight
      }, [messages,busy,finding])

      // ---- 加载历史会话列表 ----
      const loadHistory = async () => {
        try {
          const payload = await api('/chat/list', { projectId: project?.id ?? '' })
          setHistory(payload.result?.chats ?? [])
        } catch (error) { notify(error.message, true) }
      }
      const openHistory = async (targetId) => {
        if(!canSwitch())return
        try {
          setBusy(true)
          const payload = await api('/chat/history', { chatId: targetId })
          const chat = payload.result ?? { messages: [] }
          closeFind();filterHistory('')
          setChatId(chat.id)
          setMode(chat.mode === 'slow' ? 'slow' : 'fast')
          resume(chat.id)
          setMessages((chat.messages ?? []).map(item => ({
            role: item.role,
            text: item.text ?? '',
            at: item.at,
            meta: item.meta ?? (item.role === 'assistant' ? `丞相 · ${item.mode === 'slow' ? '慢速流转' : '快速答复'}` : ''),
            files: item.files ?? [],
          })))
          setShowHistory(false)
          setVoiceNote(`已载入历史会话（${(chat.messages ?? []).length} 条消息）`)
        } catch (error) { notify(error.message, true) } finally { setBusy(false) }
      }
      const deleteHistory = async (targetId) => {
        if(!canSwitch())return
        try {
          await api('/chat/delete', { chatId: targetId })
          cache.delete(JSON.stringify([draftKey,targetId]))
          if (targetId === chatId) { resume('');closeFind();setChatId(''); setMessages([]) }
          await loadHistory()
          notify('会话已删除')
        } catch (error) { notify(error.message, true) }
      }
      const newConversation = () => {
        if(!canSwitch())return
        closeFind();filterHistory('')
        resume('')
        setChatId('')
        setMessages([])
        setVoiceNote('已开启新会话')
        setShowHistory(false)
      }

      // ---- 语音输入：Web Speech API 实时识别（主）+ MediaRecorder 录音（辅）----
      const startRecording = async () => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
        if (SpeechRecognition !== undefined) {
          try {
            const recognition = new SpeechRecognition()
            recognition.lang = 'zh-CN'
            recognition.continuous = true
            recognition.interimResults = true
            baseTextRef.current = text
            recognition.onresult = event => {
              let transcript = ''
              for (let i = event.resultIndex; i < event.results.length; i++) {
                transcript += event.results[i][0].transcript
              }
              setText(`${baseTextRef.current}${baseTextRef.current ? ' ' : ''}${transcript}`)
            }
            recognition.onerror = event => {
              setVoiceNote(`语音识别出错：${event.error ?? '未知错误'}`)
              setRecording(false)
            }
            recognition.onend = () => {
              setRecording(false)
              setVoiceNote('识别结束，可继续编辑后发送')
            }
            recognition.start()
            recognitionRef.current = recognition
            setRecording(true)
            setVoiceNote('正在聆听…再次点击结束')
            return
          } catch (error) {
            notify(`语音识别启动失败：${error.message}`, true)
          }
        }
        // 回退：只录音频，结束后送服务端转写
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
          notify('当前浏览器不支持录音，请改用文字输入', true)
          return
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
          const recorder = new MediaRecorder(stream)
          chunksRef.current = []
          recorder.ondataavailable = event => { if (event.data.size > 0) chunksRef.current.push(event.data) }
          recorder.onstop = async () => {
            stream.getTracks().forEach(track => track.stop())
            const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
            setRecording(false)
            setVoiceNote('正在转写…')
            try {
              const result = await transcribeVoice(blob, `voice-${Date.now()}.webm`)
              if (result?.text) {
                setText(current => `${current}${current ? '\n' : ''}${result.text}`)
                setVoiceNote('转写完成，可继续编辑后发送')
              } else {
                setVoiceNote(result?.note ?? '未能转写，已保留音频文件')
              }
            } catch (error) {
              setVoiceNote(`转写失败：${error.message}`)
            }
          }
          recorder.start()
          recorderRef.current = recorder
          setRecording(true)
          setVoiceNote('录音中…再次点击结束')
        } catch (error) {
          notify(`无法开始录音：${error.message}`, true)
        }
      }

      const stopRecording = () => {
        const recognition = recognitionRef.current
        if (recognition !== null && recognition !== undefined) {
          try { recognition.stop() } catch { /* 已停止 */ }
          recognitionRef.current = null
          return
        }
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
      }

      const send = async () => {
        const message = text.trim()
        if (!message || busy || recording || pendingSend.current) return
        const slot=JSON.stringify([draftKey,chatId])
        const unsent=cache.get(draftKey)
        const body={message,mode,projectId:project?.id??'',department:mode==='slow'?'shangshu':'chengxiang',chatId,files:chatFiles}
        const signature=JSON.stringify(body)
        if(retry.current?.signature!==signature)retry.current={signature,id:globalThis.crypto.randomUUID?.()??Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4))).join('-')}
        pendingSend.current=true
        setBusy(true)
        let submitted=false
        try {
          const {result:plan}=await api('/chat/preview',body)
          if(!plan?.token||!plan.model||!plan.provider)throw Error('未取得调用目标，请刷新重试')
          const scope=mode==='slow'?'将登记工作包，发送项目计划、里程碑和要求':'将发送本轮问题'+(plan.history?'和最近对话':'')
          const material=chatFiles.length?'，含 '+chatFiles.length+' 份附件正文':''
          const risk=plan.local?'仅使用本机算力':'宿主可能外发并产生费用'
          if(!window.confirm(scope+material+'。本轮输入 '+plan.chars+' 字。\n'+plan.provider+' / '+plan.model+' · '+risk+'。确认继续？'))return
          closeFind()
          setText('')
          submitted=true
          setMessages(current => [...current, { role:'user',text:message,at:Date.now(),files:chatFiles }])
          const payload=await api('/chat/send',{...body,confirm:true,token:plan.token,requestId:retry.current.id})
          retry.current=null
          cache.delete(slot)
          cache.delete(draftKey)
          const reply = payload.result?.reply ?? ''
          if (payload.result?.chatId) setChatId(payload.result.chatId)
          setMessages(current => [...current, {
            role: 'assistant', text: reply, at: Date.now(),
            meta: mode === 'slow'
              ? `丞相已立旨 · ${payload.result?.roleName ?? '尚书省'} · 任务 ${payload.result?.taskId ?? ''}`
              : `丞相 · ${payload.result?.model || '默认模型'}${payload.result?.provider ? ` · ${payload.result.provider}` : ''}${payload.result?.local === true ? ' · 本机推理（较慢）' : ''}${payload.result?.local === false ? ' · 远程模型' : ''}`,
          }])
          setChatFiles([])
          notify(mode === 'slow' ? reply : '丞相已回复')
          void loadHistory()
        } catch (error) {
          if(unsent&&!cache.has(draftKey)&&!cache.has(slot)){
            cache.set(draftKey,unsent)
            cache.set(slot,unsent)
          }
          setText(current=>current||message)
          if(submitted)setMessages(current=>current.slice(0,-1))
          notify(error.message, true)
        } finally { pendingSend.current=false;setBusy(false) }
      }

      const removeFile = async (file, index) => {
        try {
          if (file.path) {
            await api('/attachment/delete', { relativePath: file.path })
          }
          setChatFiles(current => current.filter((_, i) => i !== index))
          notify('附件已删除')
        } catch (error) { notify(error.message, true) }
      }

      return h('div',{className:'paper-shade',onMouseDown:e=>{if(e.target===e.currentTarget)closeChat()}},h('aside', { ref:pane,className: 'sh-chat', role: 'dialog', 'aria-modal': 'true', 'aria-label': '君臣密奏' },
        h('div', { className: 'sh-chat-head' },
          h('span', { style: { fontSize: '22px', color: 'var(--qc-gold)' } }, '丞'),
          h('div', null, h('div', { className: 'sh-chat-title' }, '君臣密奏'), messages.length?h('button',{className:'sh-find-open',onClick:()=>{setShowHistory(false);find(true)}},'查找对话'):h('small',{title:'默认与丞相对话'},project?.title||'默认与丞相对话')),
          h('div', { className: 'sh-chat-mode', role: 'group', 'aria-label': '密奏模式' },
            h('button', { 'data-on': mode === 'fast' ? '1' : '0', onClick: () => setMode('fast'), title: '直接答复，关闭推理，响应更快' }, '快速'),
            h('button', { 'data-on': mode === 'slow' ? '1' : '0', onClick: () => setMode('slow'), title: '走三省六部流转生成回答' }, '慢速'),
          ),
          h('button', { className: 'sh-btn', 'aria-label':'查看历史会话', onClick: () => { filterHistory('');setShowHistory(current => !current); if (!showHistory) void loadHistory() }, title: '查看历史会话' }, '🕘'),
          h('button', { className: 'sh-btn', onClick: newConversation, 'aria-label':'开启新会话', title: '开启新会话' }, '＋'),
          h('button', { className: 'sh-btn', onClick: closeChat, 'aria-label': '关闭密奏' }, '×'),
        ),
        showHistory ? h('div', { className: 'sh-chat-history' },
          h('div', { className: 'sh-chat-history-head' }, h('span', null, '历史会话'), h('button', { className: 'sh-btn', onClick: () => setShowHistory(false) }, '收起')),
          (history.length>1||historyTerm)&&h('input',{type:'search',className:'sh-input','aria-label':'搜索历史会话',placeholder:'查标题或最后一条消息摘要',value:historyTerm,onChange:e=>filterHistory(e.target.value)}),
          history.length>0&&!visibleHistory.length&&h('p',{role:'status'},'未找到会话'),
          history.length === 0 ? h('div', { className: 'sh-muted', style: { padding: '10px' } }, '暂无历史会话') : h('div', { className: 'sh-list' }, visibleHistory.map(chat => h('div', { className: 'sh-chat-history-item', key: chat.id },
            h('button', { className: 'sh-chat-history-open', onClick: () => void openHistory(chat.id), title: chat.lastMessage },
              h('span', { className: 'sh-chat-history-title' }, chat.title || '未命名会话'),
              h('span', { className: 'sh-muted' }, `${chat.messageCount} 条 · ${new Date(chat.updatedAt ?? chat.createdAt).toLocaleString()}`),
            ),
            h('button', { className: 'sh-btn danger', onClick: () => void deleteHistory(chat.id), title: '删除该会话' }, '删除'),
          ))),
        ) : null,
        finding&&!showHistory&&h('div',{className:'sh-find'},
          h('input',{autoFocus:true,className:'sh-input','aria-label':'查找当前对话',placeholder:'查找当前对话',value:term,
            onChange:e=>{query(e.target.value);jump(0)},onKeyDown:e=>{
              if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();move(e.shiftKey?-1:1)}
            }}),
          needle&&h('small',{role:'status'},hit?(position+1)+' / '+hits.length+' 条':'无匹配'),
          hits.length>1&&h('button',{className:'sh-btn',onClick:()=>move(-1)},'上一条'),
          hits.length>1&&h('button',{className:'sh-btn',onClick:()=>move(1)},'下一条'),
          h('button',{className:'sh-btn',onClick:closeFind},'结束查找')),
        h('div', { className: 'sh-chat-body', ref: bodyRef },
          messages.length === 0 ? h('div', { className: 'sh-empty' }, h('div', null, mode === 'fast' ? '快速模式：直接向丞相提问，得到简明答复。' : '慢速模式：议题会转为工作包，经三省六部流转后回奏。'), h('div', { className: 'sh-muted', style: { marginTop: '8px' } }, mode === 'slow' ? (project === null ? '慢速模式需要先选择一个已准奏的项目。' : `当前项目：${project.title}`) : '当前项目：' + (project?.title ?? '未选择（快速模式不强制）'))) : messages.map((item, index) => h('div', { key: `${item.at}-${index}`, className: `sh-msg ${item.role}` }, item.meta ? h('div', { className: 'sh-msg-meta' }, item.meta) : null,
            hit?.index===index?h(React.Fragment,null,item.text.slice(0,hit.start),h('mark',{ref:matchRef},item.text.slice(hit.start,hit.end)),item.text.slice(hit.end)):item.text,
            h(FileChips, { files: item.files }))),
          busy ? h('div', { className: 'sh-msg assistant' }, h('div', { className: 'sh-msg-meta' }, '丞相'), mode === 'slow' ? '正在走三省六部流转…' : '正在拟旨…') : null,
        ),
        h('div', { className: 'sh-chat-input' },
          h('textarea', { className: 'sh-textarea', disabled:busy, value: text, onChange: e => setText(e.target.value), placeholder: mode === 'fast' ? '问丞相一个问题…' : '下达一个需要执行的任务…', onKeyDown: e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send() } } }),
          voiceNote ? h('div', { className: 'sh-voice-text', style: { marginTop: '6px' } }, voiceNote) : null,
          chatFiles.length > 0 ? h('div', { className: 'sh-list', style: { marginTop: '6px' } }, chatFiles.map((file, index) => h('span', { className: 'sh-file-chip', key: `${file.path ?? file.name}-${index}` },
            h('span', null, '📄'),
            h('span', null, file.name+' · 已读取 '+file.quote.length+' 字'),
            file.path ? h('a', { href: `${API}/attachment/download?path=${encodeURIComponent(file.path)}`, target: '_blank', rel: 'noreferrer' }, '下载') : null,
            h('button', { className: 'sh-btn danger', disabled:busy, style: { padding: '0 5px', fontSize: '10px' }, onClick: () => void removeFile(file, index), title: '删除该附件' }, '×'),
          ))) : null,
          h('div', { className: 'sh-chat-foot' },
            h('span', { className: 'sh-muted' }, mode === 'fast' ? '快速答复 · '+(state.config.fastNoThinking===false?'':'已关闭思考 · ')+'⌘/Ctrl+Enter 发送' : '走流转 · 需已准奏项目'),
            h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
              h('button', {
                className: 'sh-btn', disabled: busy, onClick: () => { if (recording) stopRecording(); else void startRecording() },
                title: recording ? '结束录音' : '语音输入（点击后说话）',
              }, recording ? h('span', null, h('span', { className: 'sh-rec-dot' }), ' 录音中') : '🎙️ 语音'),
              h('button', {
                className: 'sh-btn', disabled: busy, title: '上传附件',
                onClick: () => document.getElementById('sh-chat-file')?.click(),
              }, '📎 附件'),
              h('input', {
                id: 'sh-chat-file', type: 'file', multiple: true, className: 'sh-live',
                onChange: async e => {
                  const picked = Array.from(e.target.files ?? [])
                  e.target.value = ''
                  if (picked.length === 0) return
                  if(chatFiles.length+picked.length>10)return notify('每次最多引用 10 份附件',true)
                  setBusy(true)
                  try {
                    for (const file of picked) {
                      const format=file.name.split('.').pop().toLowerCase()
                      if(file.size>5000000)throw Error('请选择 5 MB 以内的引用文件')
                      const bytes=await file.arrayBuffer()
                      let quote
                      if(['docx','pdf'].includes(format))quote=await extractDocument(bytes,format)
                      else if(['txt','md','csv','log'].includes(format))quote=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
                      else throw Error('暂不支持直接引用此格式，请先转换为文本')
                      quote=String(quote||'').trim()
                      if(!quote)throw Error('未读到正文，扫描件请先在奏折阁识别')
                      if(quote.length>10000)throw Error('附件超过一万字，请摘取相关段落')
                      const saved=await uploadFile(file,'chat',project?.id||'general')
                      setChatFiles(current=>[...current,{name:saved.name,path:saved.relativePath,mime:saved.mime,size:saved.size,quote}])
                    }
                  } catch(error){ notify('未添加该附件：'+error.message,true) }
                  finally{setBusy(false)}
                },
              }),
              h('button', { className: 'sh-btn primary', disabled: busy || recording || text.trim() === '', onClick: () => void send() }, busy ? '处理中…' : '奏呈'),
            ),
          ),
        ),
      ))
    }
