import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { MessageCircle, X, Send, Trash2, Bot, User, ChevronDown, Sparkles, RefreshCw, Square, AlertCircle } from 'lucide-react'
import type { ChatMessage } from '../types'
import { getChatHistory, clearChatHistory } from '../api'

interface Props {
  holdings?: Array<{ trading_symbol: string; pnl: number }>
}

const SUGGESTED = [
  'What should I know about Indian market valuation?',
  'How do I read NSE/BSE financial data?',
  'What is P/E ratio and when does it matter?',
  'How do I evaluate an Indian midcap stock?',
  'What is the significance of promoter holding?',
  'How does RBI policy affect the stock market?',
]

function MessageContent({ text }: { text: string }) {
  const lines = text.split('\n')
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        if (line.trim() === '') return <div key={i} className="h-2" />

        const bulletMatch = line.match(/^(\s*)([-•*]|\d+\.)\s+(.*)/)
        if (bulletMatch) {
          return (
            <div key={i} className="flex items-start gap-2">
              <span className="text-accent-blue mt-1 shrink-0 text-xs">•</span>
              <span className="text-sm leading-relaxed">{renderInline(bulletMatch[3])}</span>
            </div>
          )
        }

        if (line.startsWith('## ') || line.startsWith('### ')) {
          const txt = line.replace(/^#+\s+/, '')
          return <p key={i} className="font-semibold text-text-primary text-sm mt-2">{txt}</p>
        }
        if (/^[A-Z][^a-z]*:$/.test(line.trim()) || (line.endsWith(':') && line.length < 50 && !line.includes(' ') === false)) {
          return <p key={i} className="font-semibold text-text-primary text-sm mt-2">{renderInline(line)}</p>
        }

        return <p key={i} className="text-sm leading-relaxed">{renderInline(line)}</p>
      })}
    </div>
  )
}

function renderInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-semibold text-text-primary">{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="bg-bg-hover px-1 py-0.5 rounded text-accent-blue text-xs font-mono">{part.slice(1, -1)}</code>
    }
    return part
  })
}

function formatMessageTime(value: string) {
  return new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default function ChatAssistant({ holdings }: Props) {
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamBuffer, setStreamBuffer] = useState('')
  const [unread, setUnread] = useState(0)
  const [historyError, setHistoryError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const historyLoaded = useRef(false)
  const abortControllerRef = useRef<AbortController | null>(null)

  const symbolMatch = location.pathname.match(/\/research\/([^/]+)/)
  const currentSymbol = symbolMatch?.[1] ?? null

  useEffect(() => {
    if (historyLoaded.current) return
    historyLoaded.current = true
    getChatHistory(60)
      .then(setMessages)
      .catch(() => setHistoryError('Previous chat history could not be loaded. New messages will still work.'))
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streamBuffer])

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 100)
    if (open) setUnread(0)
  }, [open])

  async function sendMessage(text: string) {
    if (!text.trim() || streaming) return
    const controller = new AbortController()
    abortControllerRef.current = controller
    setInput('')
    setStreaming(true)
    setStreamBuffer('')
    setHistoryError('')

    const tempUserMsg: ChatMessage = { id: Date.now(), role: 'user', content: text.trim(), created_at: new Date().toISOString() }
    setMessages(prev => [...prev, tempUserMsg])

    // Build portfolio context for the request
    const portfolio = holdings ? { holdings } : null
    let full = ''

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ message: text.trim(), portfolio, currentSymbol }),
      })

      if (!response.ok) {
        const err = await response.json()
        throw new Error(err.error || `HTTP ${response.status}`)
      }

      const reader = response.body!.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let assistantId = Date.now() + 1

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          const msg = JSON.parse(line.slice(6))
          if (msg.error) throw new Error(msg.error)
          if (msg.done) {
            if (msg.id) assistantId = msg.id
            if (msg.userMsgId) {
              setMessages(prev => prev.map(m => m.id === tempUserMsg.id ? { ...m, id: msg.userMsgId } : m))
            }
            break
          }
          if (msg.chunk) { full += msg.chunk; setStreamBuffer(full) }
        }
      }

      setStreamBuffer('')
      const assistantMsg: ChatMessage = {
        id: assistantId, role: 'assistant', content: full, created_at: new Date().toISOString(),
      }
      setMessages(prev => [...prev, assistantMsg])
      if (!open) setUnread(u => u + 1)
    } catch (e) {
      const wasAborted = controller.signal.aborted || (e instanceof Error && e.name === 'AbortError')
      setStreamBuffer('')
      if (wasAborted) {
        if (full.trim()) {
          setMessages(prev => [...prev, {
            id: Date.now() + 2,
            role: 'assistant',
            content: `${full}\n\nResponse stopped.`,
            created_at: new Date().toISOString(),
          }])
        }
        return
      }
      const errMsg: ChatMessage = {
        id: Date.now() + 2, role: 'assistant',
        content: `Sorry, something went wrong: ${e instanceof Error ? e.message : 'Unknown error'}`,
        created_at: new Date().toISOString(),
      }
      setMessages(prev => [...prev, errMsg])
    } finally {
      setStreaming(false)
      abortControllerRef.current = null
    }
  }

  async function handleClear() {
    setHistoryError('')
    await clearChatHistory().catch(() => {})
    setMessages([])
  }

  function handleStop() {
    abortControllerRef.current?.abort()
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(input) }
  }

  const isEmpty = messages.length === 0 && !streaming
  const lastUserPrompt = [...messages].reverse().find(msg => msg.role === 'user')?.content ?? ''

  return (
    <>
      {open && (
        <div className="fixed bottom-20 right-4 z-50 flex flex-col w-[380px] max-w-[calc(100vw-2rem)] h-[580px] max-h-[calc(100vh-6rem)] bg-bg-card border border-bg-border rounded-2xl shadow-2xl overflow-hidden fade-in">

          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-bg-border bg-bg-secondary shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-accent-blue/30 to-accent-purple/30 flex items-center justify-center border border-accent-blue/20">
                <Sparkles size={14} className="text-accent-blue" />
              </div>
              <div>
                <div className="text-text-primary font-semibold text-sm">Finance Assistant</div>
                <div className="text-text-muted text-xs flex items-center gap-1">
                  <div className="w-1.5 h-1.5 rounded-full bg-accent-green" />
                  Expert AI · GPT-4o mini
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button onClick={handleClear} className="p-1.5 rounded-lg text-text-muted hover:text-accent-red hover:bg-accent-red/10 transition-colors" title="Clear history">
                  <Trash2 size={13} />
                </button>
              )}
              <button onClick={() => setOpen(false)} className="p-1.5 rounded-lg text-text-muted hover:text-text-secondary hover:bg-bg-hover transition-colors">
                <ChevronDown size={15} />
              </button>
            </div>
          </div>

          {/* Context badge */}
          {(currentSymbol || holdings) && (
            <div className="px-4 py-2 bg-accent-blue/5 border-b border-accent-blue/10 flex items-center gap-2 flex-wrap">
              <span className="text-accent-blue text-xs font-medium">Context:</span>
              {currentSymbol && <span className="badge-blue text-xs">{currentSymbol}</span>}
              {holdings && <span className="text-text-muted text-xs">{holdings.length} holdings</span>}
            </div>
          )}

          <div className="px-4 py-2.5 bg-bg-hover/60 border-b border-bg-border">
            <p className="text-text-muted text-[11px] leading-relaxed">
              Uses your portfolio context plus model knowledge. It can be helpful for framing decisions, but it may not reflect live exchange data unless that data is in the app.
            </p>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {historyError && (
              <div className="flex items-start gap-2 rounded-xl border border-accent-yellow/20 bg-accent-yellow/10 px-3 py-2.5 text-accent-yellow text-xs">
                <AlertCircle size={13} className="mt-0.5 shrink-0" />
                <span>{historyError}</span>
              </div>
            )}

            {isEmpty && (
              <div className="flex flex-col items-center text-center gap-4 pt-4">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-accent-blue/20 to-accent-purple/20 border border-accent-blue/20 flex items-center justify-center">
                  <Sparkles size={24} className="text-accent-blue" />
                </div>
                <div>
                  <p className="text-text-primary font-semibold mb-1">Ask me anything about finance</p>
                  <p className="text-text-muted text-xs leading-relaxed">
                    Expert in Indian markets, NSE/BSE stocks, valuation, and investing strategy.
                  </p>
                </div>
                <div className="w-full space-y-1.5 mt-2">
                  {SUGGESTED.map((q, i) => (
                    <button key={i} onClick={() => sendMessage(q)}
                      className="w-full text-left text-xs text-text-secondary bg-bg-hover hover:bg-bg-hover/80 hover:text-accent-blue border border-bg-border hover:border-accent-blue/30 rounded-xl px-3 py-2 transition-colors">
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map(msg => (
              <div key={msg.id} className={`flex gap-2.5 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                <div className={`w-7 h-7 rounded-xl shrink-0 flex items-center justify-center ${msg.role === 'user' ? 'bg-accent-blue/20' : 'bg-accent-purple/20'}`}>
                  {msg.role === 'user'
                    ? <User size={13} className="text-accent-blue" />
                    : <Bot size={13} className="text-accent-purple" />}
                </div>
                <div className={`max-w-[85%] ${msg.role === 'user' ? 'items-end' : 'items-start'} flex flex-col`}>
                  <div className={`rounded-2xl px-3.5 py-2.5 ${msg.role === 'user' ? 'bg-accent-blue/15 text-text-primary rounded-tr-sm' : 'bg-bg-hover text-text-primary rounded-tl-sm'}`}>
                    {msg.role === 'assistant'
                      ? <MessageContent text={msg.content} />
                      : <p className="text-sm leading-relaxed">{msg.content}</p>}
                  </div>
                  <span className="text-[11px] text-text-muted mt-1 px-1">
                    {formatMessageTime(msg.created_at)}
                  </span>
                </div>
              </div>
            ))}

            {streaming && (
              <div className="flex gap-2.5">
                <div className="w-7 h-7 rounded-xl shrink-0 flex items-center justify-center bg-accent-purple/20">
                  <Bot size={13} className="text-accent-purple" />
                </div>
                <div className="max-w-[85%] flex flex-col items-start">
                  <div className="rounded-2xl rounded-tl-sm px-3.5 py-2.5 bg-bg-hover text-text-primary">
                    {streamBuffer
                      ? <MessageContent text={streamBuffer} />
                      : (
                        <div className="flex items-center gap-1.5 py-0.5">
                          {[0, 1, 2].map(i => (
                            <div key={i} className="w-1.5 h-1.5 rounded-full bg-accent-purple/60 animate-bounce" style={{ animationDelay: `${i * 150}ms` }} />
                          ))}
                        </div>
                      )}
                  </div>
                  <span className="text-[11px] text-text-muted mt-1 px-1">Streaming…</span>
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="px-4 py-3 border-t border-bg-border bg-bg-secondary shrink-0">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-text-muted text-[11px]">Enter to send · Shift+Enter for new line</div>
              <div className="flex items-center gap-2">
                {lastUserPrompt && !streaming && (
                  <button
                    onClick={() => sendMessage(lastUserPrompt)}
                    className="flex items-center gap-1.5 text-xs text-text-muted hover:text-accent-blue transition-colors"
                  >
                    <RefreshCw size={11} />
                    Regenerate
                  </button>
                )}
                {streaming && (
                  <button
                    onClick={handleStop}
                    className="flex items-center gap-1.5 text-xs text-accent-red hover:text-accent-red/80 transition-colors"
                  >
                    <Square size={11} />
                    Stop
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={streaming}
                placeholder="Ask about Indian stocks, valuation, strategy…"
                rows={1}
                className="flex-1 bg-bg-hover border border-bg-border rounded-xl px-3 py-2.5 text-sm text-text-primary placeholder-text-muted outline-none focus:border-accent-blue/50 transition-colors resize-none leading-relaxed disabled:opacity-50"
                style={{ minHeight: '40px', maxHeight: '120px' }}
                onInput={e => {
                  const el = e.currentTarget
                  el.style.height = 'auto'
                  el.style.height = Math.min(el.scrollHeight, 120) + 'px'
                }}
              />
              <button
                onClick={() => sendMessage(input)}
                disabled={!input.trim() || streaming}
                className="w-9 h-9 rounded-xl bg-accent-blue hover:bg-accent-blue/80 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors shrink-0"
              >
                <Send size={14} className="text-white" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating button */}
      <button
        onClick={() => setOpen(o => !o)}
        className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-2xl shadow-lg transition-all duration-200 ${
          open
            ? 'bg-bg-card border border-bg-border text-text-secondary hover:text-text-primary'
            : 'bg-accent-blue hover:bg-accent-blue/90 text-white'
        }`}
      >
        {open ? <X size={16} /> : <MessageCircle size={16} />}
        <span className="text-sm font-medium">{open ? 'Close' : 'Ask AI'}</span>
        {!open && unread > 0 && (
          <span className="w-5 h-5 rounded-full bg-accent-red text-white text-xs font-bold flex items-center justify-center -ml-1">
            {unread}
          </span>
        )}
      </button>
    </>
  )
}
