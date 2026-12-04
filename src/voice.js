/**
 * 语音转文字模块 — 优先使用宿主的 ASR 服务，回退到保存文件说明。
 */
import { writeFile, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

const MAX_AUDIO_BYTES = 25 * 1024 * 1024 // 25MB 音频上限

export async function transcribeAudio({ asrService, attachmentsRoot, audioBuffer, mime, filename }) {
  if (audioBuffer.length === 0) throw new Error('音频内容为空')
  if (audioBuffer.length > MAX_AUDIO_BYTES) throw new Error('音频文件超过 25MB 限制')

  // 策略1：宿主 ASR 服务
  if (asrService && typeof asrService.transcribe === 'function') {
    try {
      const result = await asrService.transcribe(audioBuffer, { mime, filename })
      if (result?.text) return { text: result.text, source: 'host-asr', model: result.model || '' }
    } catch (error) {
      console.warn('[sansheng] host ASR failed, falling back:', error?.message)
    }
  }

  // 策略2：保存音频文件，返回文件路径（前端可用 Web Speech API 或播放后人工输入）
  const dir = join(attachmentsRoot, 'voice', 'incoming')
  await mkdir(dir, { recursive: true })
  const ext = (mime.match(/\/(\w+)/)?.[1] || 'webm').slice(0, 8)
  const stored = `${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`
  const filePath = join(dir, stored)
  await writeFile(filePath, audioBuffer)

  return {
    text: '',
    source: 'saved',
    path: filePath,
    relativePath: join('voice', 'incoming', stored),
    mime,
    size: audioBuffer.length,
    note: '宿主未提供 ASR 服务，音频已保存。前端可使用 Web Speech API（SpeechRecognition）本地转写，或上传云端 ASR。',
  }
}

export async function cleanupAudio(filePath) {
  await rm(filePath, { force: true }).catch(() => {})
}