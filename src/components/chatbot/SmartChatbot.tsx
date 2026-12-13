import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageCircle, X, Send, Bot, User, Database, ArrowRight, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { api } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { getErrorMessage } from '@/utils/errorHandling';
import ReactMarkdown from 'react-markdown';

interface AssistantStructuredMeta {
  summary?: string;
  status?: string;
  value?: string;
  date?: string;
  sourceName?: string;
  actionLabel?: string;
  actionUrl?: string;
  updatedAt?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source?: 'database';
  structured?: AssistantStructuredMeta;
  timestamp: Date;
}

interface QuickAction {
  id: string;
  label: string;
}

const DEFAULT_QUICK_ACTIONS: QuickAction[] = [
  { id: 'MY_FEE_BALANCE', label: 'My Fee Balance' },
  { id: 'MY_PAYMENT_HISTORY', label: 'My Payment History' },
  { id: 'MY_ROOM_DETAILS', label: 'My Room Details' },
  { id: 'HOSTEL_RULES', label: 'Hostel Rules' },
  { id: 'HOSTEL_POLICIES', label: 'Hostel Policies' },
  { id: 'LAUNDRY_TIMINGS', label: 'Laundry Timings' },
  { id: 'MY_LEAVE_REQUESTS', label: 'My Leave Requests' },
  { id: 'MY_COMPLAINTS', label: 'My Complaints' },
  { id: 'HOSTEL_ANNOUNCEMENTS', label: 'Hostel Announcements' },
];

interface SmartChatbotProps {
  isAdmin?: boolean;
}

export function SmartChatbot({ isAdmin = false }: SmartChatbotProps) {
  const { user, hasFeature } = useAuth();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [quickActions, setQuickActions] = useState<QuickAction[]>(DEFAULT_QUICK_ACTIONS);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isEntitledStudent = Boolean(!isAdmin && user?.role === 'student' && hasFeature('student_help_assistant'));

  // Detect soft keyboard on mobile so floating trigger never covers focused inputs
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const handleViewportResize = () => {
      const keyboardVisible = vv.height < window.innerHeight * 0.72;
      setIsKeyboardOpen(keyboardVisible);
    };
    vv.addEventListener('resize', handleViewportResize);
    return () => vv.removeEventListener('resize', handleViewportResize);
  }, []);

  // Load quick actions and welcome message when panel opens
  useEffect(() => {
    if (!isOpen || !isEntitledStudent) return;

    setMessages((prev) => {
      if (prev.length > 0) return prev;
      return [
        {
          id: 'welcome',
          role: 'assistant',
          content:
            "Hi! I'm your **Hosteliq Assistant**. Choose a quick topic below or ask about your fees, room, hostel rules, laundry schedule, leave status, complaints, or announcements.",
          source: 'database',
          timestamp: new Date(),
        },
      ];
    });

    api
      .get('/chat/quick-actions')
      .then((res) => {
        if (Array.isArray(res.data?.quickActions) && res.data.quickActions.length > 0) {
          setQuickActions(res.data.quickActions);
        }
      })
      .catch(() => {
        // Keep defaults cleanly
      });
  }, [isOpen, isEntitledStudent]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const sendQuery = useCallback(
    async ({ text, quickActionId }: { text: string; quickActionId?: string }) => {
      const trimmed = text.trim();
      if (!trimmed || isLoading || !user || !isEntitledStudent) return;

      const userMsg: ChatMessage = {
        id: `${Date.now()}_u`,
        role: 'user',
        content: trimmed,
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, userMsg]);
      if (!quickActionId) setInput('');
      setIsLoading(true);

      try {
        const response = await api.post('/chat', {
          message: trimmed,
          ...(quickActionId ? { quickActionId } : {}),
        });

        const data = response.data;
        const botMsg: ChatMessage = {
          id: `${Date.now()}_a`,
          role: 'assistant',
          content: data.reply || 'No response received.',
          source: 'database',
          structured: data.structured,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, botMsg]);
      } catch (err: unknown) {
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}_err`,
            role: 'assistant',
            content: getErrorMessage(err, 'Unable to reach Hosteliq Assistant. Please try again.'),
            timestamp: new Date(),
          },
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, user, isEntitledStudent]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendQuery({ text: input });
    }
  };

  if (!isEntitledStudent) {
    return null;
  }

  return (
    <>
      {/* Floating Action Button positioned safely above MobileBottomNav (h-16 + safe-area) */}
      <AnimatePresence>
        {!isOpen && !isKeyboardOpen && (
          <motion.div
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] right-4 md:bottom-6 md:right-6 z-40"
          >
            <Button
              type="button"
              onClick={() => setIsOpen(true)}
              aria-label="Open Hosteliq Assistant"
              className="h-12 w-12 md:h-14 md:w-14 rounded-full shadow-lg shadow-primary/35 hover:shadow-xl hover:shadow-primary/50 transition-all duration-200"
              size="icon"
            >
              <MessageCircle className="h-5 w-5 md:h-6 md:w-6" />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lightweight Responsive Assistant Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] left-3 right-3 sm:left-auto sm:right-6 md:bottom-6 z-50 sm:w-[375px] h-[min(68vh,500px)] flex flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-secondary/50 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center">
                  <Bot className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground leading-tight">Hosteliq Assistant</p>
                  <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <Database className="w-2.5 h-2.5 text-emerald-400" />
                    Verified Hostel Records
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                aria-label="Close Hosteliq Assistant"
                className="h-8 w-8 rounded-full"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Messages Area */}
            <ScrollArea className="flex-1 p-3" ref={scrollRef}>
              <div className="space-y-3">
                {/* Quick Actions Bar */}
                <div className="flex flex-wrap gap-1.5 pb-2 border-b border-border/40">
                  {quickActions.map((qa) => (
                    <button
                      key={qa.id}
                      type="button"
                      disabled={isLoading}
                      onClick={() => sendQuery({ text: qa.label, quickActionId: qa.id })}
                      className="text-[11px] px-2.5 py-1 rounded-full border border-border bg-secondary/60 hover:bg-primary/15 hover:border-primary/40 hover:text-primary transition-colors text-foreground/90 disabled:opacity-50"
                    >
                      {qa.label}
                    </button>
                  ))}
                </div>

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    {msg.role === 'assistant' && (
                      <div className="h-6 w-6 rounded-full bg-primary/15 flex items-center justify-center shrink-0 mt-1">
                        <Sparkles className="h-3 w-3 text-primary" />
                      </div>
                    )}
                    <div
                      className={`max-w-[84%] rounded-xl px-3 py-2 text-xs sm:text-sm space-y-2 ${
                        msg.role === 'user'
                          ? 'bg-primary text-primary-foreground rounded-br-sm'
                          : 'bg-secondary text-foreground rounded-bl-sm'
                      }`}
                    >
                      {msg.role === 'assistant' ? (
                        <div className="prose prose-sm prose-invert max-w-none [&_p]:m-0 [&_p]:leading-relaxed [&_ul]:my-1 [&_li]:my-0.5 text-xs sm:text-[13px]">
                          <ReactMarkdown>{msg.content}</ReactMarkdown>
                        </div>
                      ) : (
                        <p className="text-xs sm:text-[13px]">{msg.content}</p>
                      )}

                      {msg.role === 'assistant' && msg.structured && (
                        <div className="pt-1.5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
                          <div className="flex items-center gap-1.5">
                            {msg.structured.sourceName && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-white/15">
                                {msg.structured.sourceName}
                              </Badge>
                            )}
                            {msg.structured.status && (
                              <span className="font-medium text-foreground/80">{msg.structured.status}</span>
                            )}
                          </div>
                          {msg.structured.actionUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsOpen(false);
                                navigate(msg.structured!.actionUrl!);
                              }}
                              className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                            >
                              {msg.structured.actionLabel || 'Open'}
                              <ArrowRight className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    {msg.role === 'user' && (
                      <div className="h-6 w-6 rounded-full bg-primary/20 flex items-center justify-center shrink-0 mt-1">
                        <User className="h-3 w-3 text-primary" />
                      </div>
                    )}
                  </div>
                ))}

                {isLoading && (
                  <div className="flex gap-2 justify-start items-center text-xs text-muted-foreground pl-8 py-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" />
                    Checking your hostel records...
                  </div>
                )}
              </div>
            </ScrollArea>

            {/* Input Footer */}
            <div className="p-2.5 border-t border-border bg-secondary/30 flex items-center gap-2 shrink-0">
              <Input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about fees, rules, room, laundry..."
                className="h-9 text-xs bg-background border-border"
                disabled={isLoading}
                maxLength={300}
              />
              <Button
                type="button"
                size="icon"
                onClick={() => sendQuery({ text: input })}
                disabled={!input.trim() || isLoading}
                className="h-9 w-9 shrink-0"
                aria-label="Send query"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
