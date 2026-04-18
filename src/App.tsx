/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from "react";
import { 
  Keyboard, 
  Settings, 
  RotateCcw, 
  Clock, 
  Languages, 
  BarChart2, 
  Trophy,
  Activity,
  Quote as QuoteIcon,
  Sparkles,
  Loader2
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer 
} from "recharts";
import { GoogleGenAI } from "@google/genai";
import { cn } from "./lib/utils";
import { WORD_LISTS, TIME_OPTIONS, MODES } from "./constants";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

type GameState = "start" | "playing" | "finished";
type GameMode = "words" | "quote";

interface StatEntry {
  second: number;
  wpm: number;
  raw: number;
  errors: number;
}

export default function App() {
  const [gameState, setGameState] = useState<GameState>("start");
  const [mode, setMode] = useState<GameMode>("words");
  const [language, setLanguage] = useState<string>("english");
  const [testTime, setTestTime] = useState<number>(30);
  const [words, setWords] = useState<string[]>([]);
  const [typedHistory, setTypedHistory] = useState<string[]>([]);
  const [currentInput, setCurrentInput] = useState("");
  const [timeLeft, setTimeLeft] = useState(testTime);
  const [history, setHistory] = useState<StatEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  
  const [stats, setStats] = useState({
    wpm: 0,
    accuracy: 0,
    rawWpm: 0,
    errors: 0,
    characters: 0
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const wordsContainerRef = useRef<HTMLDivElement>(null);

  const generateWords = useCallback((lang: string) => {
    const list = WORD_LISTS[lang] || WORD_LISTS.english;
    const shuffled = [...list].sort(() => Math.random() - 0.5);
    const repeated = Array(10).fill(shuffled).flat();
    setWords(repeated);
  }, []);

  const fetchQuote = useCallback(async (lang: string) => {
    setIsLoading(true);
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Generate a short, inspiring quote in ${lang}. Only return the quote text, no authors or explanation. Max 20 words.`,
      });
      const quote = response.text || "Life is what happens when you're busy making other plans.";
      setWords(quote.toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()]/g,"").split(" "));
    } catch (error) {
      console.error("AI Error:", error);
      generateWords(lang);
    } finally {
      setIsLoading(false);
    }
  }, [generateWords]);

  const resetTest = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    setGameState("start");
    setTypedHistory([]);
    setCurrentInput("");
    setTimeLeft(testTime);
    setHistory([]);
    
    if (mode === "quote") {
      fetchQuote(language);
    } else {
      generateWords(language);
    }
    
    setTimeout(() => inputRef.current?.focus(), 100);
  }, [testTime, language, mode, generateWords, fetchQuote]);

  useEffect(() => {
    resetTest();
  }, [language, mode, resetTest]);

  const startTimer = () => {
    if (timerRef.current) return;
    
    setGameState("playing");
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          setGameState("finished");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  useEffect(() => {
    if (gameState === "playing") {
      const interval = setInterval(() => {
        const elapsedTime = testTime - timeLeft;
        if (elapsedTime <= 0) return;

        const totalChars = typedHistory.join(" ").length + currentInput.length;
        const currentWpm = Math.round((totalChars / 5) / (elapsedTime / 60));
        
        setHistory(prev => [...prev, {
          second: elapsedTime,
          wpm: currentWpm,
          raw: currentWpm,
          errors: stats.errors
        }]);
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [gameState, timeLeft, typedHistory, currentInput, testTime, stats.errors]);

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    
    if (gameState === "start" && value.length > 0) {
      startTimer();
    }

    if (value.endsWith(" ")) {
      if (currentWordIndex === words.length - 1 && value.trim() === words[currentWordIndex]) {
        setTypedHistory((prev) => [...prev, value.trim()]);
        setGameState("finished");
        if (timerRef.current) clearInterval(timerRef.current);
      } else {
        setTypedHistory((prev) => [...prev, value.trim()]);
        setCurrentInput("");
      }
    } else {
      setCurrentInput(value);
      // Auto finish if last word is typed correctly (without space)
      if (mode === "quote" && currentWordIndex === words.length - 1 && value === words[currentWordIndex]) {
         setTypedHistory((prev) => [...prev, value]);
         setGameState("finished");
         if (timerRef.current) clearInterval(timerRef.current);
      }
    }
  };

  useEffect(() => {
    if (gameState === "finished") {
      const allTyped = [...typedHistory, currentInput].filter(Boolean).join(" ");
      const allWords = words.slice(0, typedHistory.length + (currentInput ? 1 : 0)).join(" ");
      
      let correctChars = 0;
      let incorrectChars = 0;
      
      for (let i = 0; i < allTyped.length; i++) {
        if (allTyped[i] === allWords[i]) {
          correctChars++;
        } else {
          incorrectChars++;
        }
      }

      const activeTime = testTime - timeLeft;
      const minutes = activeTime / 60;
      const wpm = minutes > 0 ? Math.round((correctChars / 5) / minutes) : 0;
      const rawWpm = minutes > 0 ? Math.round(((correctChars + incorrectChars) / 5) / minutes) : 0;
      const accuracy = correctChars + incorrectChars > 0 
        ? Math.round((correctChars / (correctChars + incorrectChars)) * 100) 
        : 0;

      setStats({
        wpm,
        accuracy,
        rawWpm,
        errors: incorrectChars,
        characters: correctChars + incorrectChars
      });
    }
  }, [gameState, typedHistory, currentInput, words, testTime, timeLeft]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        e.preventDefault();
        resetTest();
      }
      if (e.key === "Escape") {
        setGameState("start");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [resetTest]);

  const currentWordIndex = typedHistory.length;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8 bg-bg selection:bg-main selection:text-bg">
      {/* Header */}
      <header className="fixed top-0 w-full max-w-5xl flex items-center justify-between px-8 py-6 z-50 glass rounded-b-3xl mt-0">
        <motion.div 
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="flex items-center gap-3"
        >
          <div className="p-2 bg-main rounded-xl shadow-[0_0_20px_rgba(226,183,20,0.3)]">
            <Keyboard className="w-5 h-5 text-bg" />
          </div>
          <h1 className="text-xl font-bold font-mono tracking-tighter text-text">monkeytypenice</h1>
        </motion.div>
        
        <nav className="flex items-center gap-10 text-sub">
          {[
            { Icon: Keyboard, label: "test" },
            { Icon: Trophy, label: "leads" },
            { Icon: Activity, label: "about" }
          ].map(({ Icon, label }) => (
            <motion.div 
              key={label}
              whileHover={{ y: -2 }}
              className="flex items-center gap-2.5 hover:text-text cursor-pointer transition-colors group"
            >
              <Icon className="w-4 h-4 group-hover:text-main transition-colors" />
              <span className="text-[10px] font-mono uppercase tracking-[0.2em]">{label}</span>
            </motion.div>
          ))}
          <Settings className="w-4 h-4 hover:text-main cursor-pointer transition-all hover:rotate-180 duration-500" />
        </nav>
      </header>

      <main className="w-full max-w-5xl flex-1 flex flex-col pt-32 transition-all duration-500">
        <AnimatePresence mode="wait">
          {gameState !== "finished" ? (
            <motion.div 
              key="test"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.02 }}
              className="flex-1 flex flex-col items-center justify-center gap-12"
            >
              {/* Settings selectors */}
              {gameState === "start" && (
                <motion.div 
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex flex-col items-center gap-4"
                >
                  <div className="flex items-center gap-4 glass rounded-3xl p-3 px-8 shadow-2xl">
                    <div className="flex items-center gap-3 px-4 border-r border-white/5">
                      <Sparkles className="w-3.5 h-3.5 text-main" />
                      {MODES.map(m => (
                        <button 
                          key={m} 
                          onClick={() => setMode(m as GameMode)}
                          className={cn(
                            "text-[10px] font-mono uppercase tracking-widest transition-all px-4 py-2 rounded-xl",
                            mode === m ? "bg-main text-bg font-bold shadow-[0_5px_15px_rgba(226,183,20,0.3)]" : "text-sub hover:text-text active:scale-95"
                          )}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    
                    <div className={cn(
                      "flex items-center gap-3 px-4 border-r border-white/5 transition-opacity duration-300",
                      mode === "quote" ? "opacity-20 pointer-events-none" : "opacity-100"
                    )}>
                      <Clock className="w-3.5 h-3.5 text-sub" />
                      {TIME_OPTIONS.map(time => (
                        <button 
                          key={time} 
                          onClick={() => setTestTime(time)}
                          className={cn(
                            "text-[10px] font-mono transition-all px-3 py-2 rounded-xl",
                            testTime === time ? "text-main font-bold" : "text-sub hover:text-text active:scale-95"
                          )}
                        >
                          {time}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3 px-4">
                      <Languages className="w-3.5 h-3.5 text-sub" />
                      {Object.keys(WORD_LISTS).map(lang => (
                        <button 
                          key={lang} 
                          onClick={() => setLanguage(lang)}
                          className={cn(
                            "text-[10px] font-mono uppercase tracking-widest transition-all px-3 py-2 rounded-xl",
                            language === lang ? "text-main font-bold" : "text-sub hover:text-text active:scale-95"
                          )}
                        >
                          {lang.slice(0, 2)}
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}

              {/* Timer Display */}
              {gameState === "playing" && (
                 <motion.div 
                   initial={{ opacity: 0, y: -25 }}
                   animate={{ opacity: 1, y: 0 }}
                   className="text-5xl font-mono text-main font-bold tracking-tighter"
                 >
                   {mode === "quote" ? `${currentWordIndex}/${words.length}` : timeLeft}
                 </motion.div>
              )}

              {/* Typing Area */}
              <div 
                className="relative w-full overflow-hidden min-h-[240px] flex items-center justify-center py-10"
                onClick={() => inputRef.current?.focus()}
              >
                <input
                  ref={inputRef}
                  type="text"
                  className="absolute opacity-0 pointer-events-none"
                  autoFocus
                  value={currentInput}
                  onChange={handleInput}
                  onBlur={() => inputRef.current?.focus()}
                />

                {isLoading ? (
                  <div className="flex flex-col items-center gap-3 text-sub">
                    <Loader2 className="w-8 h-8 animate-spin text-main" />
                    <span className="font-mono text-sm">Generating AI Quote...</span>
                  </div>
                ) : (
                  <div 
                    ref={wordsContainerRef}
                    className="flex flex-wrap gap-x-4 gap-y-2 text-2xl font-mono leading-relaxed transition-all duration-300"
                  >
                    {words.slice(0, mode === "quote" ? words.length : 50).map((word, wIdx) => {
                      const isTyped = wIdx < typedHistory.length;
                      const isCurrent = wIdx === typedHistory.length;
                      const typedWord = isTyped ? typedHistory[wIdx] : (isCurrent ? currentInput : "");
                      
                      return (
                        <div key={wIdx} className="relative flex whitespace-nowrap">
                          {word.split("").map((char, cIdx) => {
                            const typedChar = typedWord[cIdx];
                            const isCorrect = typedChar === char;
                            const isIncorrect = typedChar !== undefined && typedChar !== char;
                            
                            return (
                              <span 
                                key={cIdx} 
                                className={cn(
                                  "transition-all duration-100 border-b-2 border-transparent",
                                  isCorrect && "text-text",
                                  isIncorrect && "text-error border-error-muted bg-error/10 rounded-sm",
                                  !isCorrect && !isIncorrect && "text-sub"
                                )}
                              >
                                {char}
                              </span>
                            );
                          })}
                          {/* Handle extra characters */}
                          {typedWord.length > word.length && typedWord.slice(word.length).split("").map((char, cIdx) => (
                             <span key={`extra-${cIdx}`} className="text-error opacity-50">{char}</span>
                          ))}
                          
                          {/* Caret */}
                          {isCurrent && (
                            <motion.div 
                              layoutId="caret"
                              className="absolute bg-main w-0.5 h-full left-0 z-10 shadow-[0_0_20px_rgba(226,183,20,0.8)]"
                              style={{ left: `${currentInput.length * 0.62}em` }}
                              animate={{ opacity: [1, 0, 1] }}
                              transition={{ duration: 1, repeat: Infinity }}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <motion.button 
                whileHover={{ scale: 1.15, rotate: 180 }}
                whileTap={{ scale: 0.9 }}
                onClick={resetTest}
                className="p-5 rounded-3xl glass hover:text-main transition-all group shadow-xl"
              >
                <RotateCcw className="w-6 h-6 transition-transform duration-700" />
              </motion.button>
            </motion.div>
          ) : (
            <motion.div 
              key="results"
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex-1 flex flex-col gap-16"
            >
              <div className="grid grid-cols-4 gap-6">
                {[
                  { label: "wpm", val: stats.wpm, accent: true },
                  { label: "acc", val: `${stats.accuracy}%`, accent: true },
                  { label: "raw", val: stats.rawWpm },
                  { label: "chars", val: stats.characters, sub: `${stats.errors} err` }
                ].map((stat, i) => (
                  <motion.div 
                    key={stat.label}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.1 }}
                    className="glass p-8 rounded-[2rem] flex flex-col gap-2 relative overflow-hidden group"
                  >
                    <div className="absolute top-0 right-0 w-32 h-32 bg-main/5 blur-[40px] rounded-full -mr-16 -mt-16 group-hover:bg-main/10 transition-colors duration-500" />
                    <span className="text-sub text-[10px] font-mono uppercase tracking-[0.3em] font-bold">{stat.label}</span>
                    <div className="flex items-baseline gap-2">
                       <span className={cn(
                        "text-5xl font-bold tracking-tighter",
                        stat.accent ? "text-main" : "text-text"
                      )}>{stat.val}</span>
                      {stat.sub && <span className="text-sub text-[10px] font-mono opacity-50">{stat.sub}</span>}
                    </div>
                  </motion.div>
                ))}
              </div>

              <motion.div 
                initial={{ opacity: 0, scale: 0.99 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.4 }}
                className="w-full h-80 glass rounded-[2.5rem] p-8 shadow-2xl relative overflow-hidden"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={history}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ffffff03" />
                    <XAxis 
                      dataKey="second" 
                      stroke="#5c5e62" 
                      fontSize={10} 
                      tickLine={false} 
                      axisLine={false} 
                      fontFamily="monospace"
                    />
                    <YAxis 
                      stroke="#5c5e62" 
                      fontSize={10} 
                      tickLine={false} 
                      axisLine={false} 
                      fontFamily="monospace"
                    />
                    <Tooltip 
                      contentStyle={{ backgroundColor: "#121213", border: "1px solid #ffffff08", borderRadius: "16px", fontSize: "11px", fontFamily: "monospace" }}
                      itemStyle={{ color: "#e2b714" }}
                      cursor={{ stroke: "#e2b71410", strokeWidth: 2 }}
                    />
                    <Line 
                      type="monotone" 
                      dataKey="wpm" 
                      stroke="#e2b714" 
                      strokeWidth={4} 
                      dot={false}
                      animationDuration={2000}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </motion.div>

              <div className="flex justify-center gap-8 mb-10">
                <motion.button 
                  whileHover={{ scale: 1.05, y: -2 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={resetTest}
                  className="flex items-center gap-4 px-12 py-5 bg-main text-bg rounded-2xl transition-all font-bold tracking-widest shadow-[0_15px_40px_rgba(226,183,20,0.2)]"
                >
                  <RotateCcw className="w-5 h-5" />
                  RESTART
                </motion.button>
                <motion.button 
                  whileHover={{ scale: 1.05, y: -2 }}
                  whileTap={{ scale: 0.95 }}
                  className="flex items-center gap-4 px-12 py-5 glass border border-white/5 hover:border-main/40 text-text rounded-2xl transition-all font-bold tracking-widest"
                >
                  <BarChart2 className="w-5 h-5" />
                  ANALYSIS
                </motion.button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-5xl flex items-center justify-between text-sub text-[9px] font-mono uppercase tracking-[0.3em] pb-10 mt-auto">
        <div className="flex items-center gap-10">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="glass px-2 py-1 rounded-lg text-text font-bold">tab</span>
              <span className="opacity-30">+</span>
              <span className="glass px-2 py-1 rounded-lg text-text font-bold">enter</span>
              <span className="ml-2">reset</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="glass px-2 py-1 rounded-lg text-text font-bold">esc</span>
              <span className="ml-2">settings</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-8">
             <span className="hover:text-text cursor-pointer transition-colors border-b border-transparent hover:border-main/50 pb-0.5">v2.1.0 prime</span>
             <span className="hover:text-text cursor-pointer transition-colors border-b border-transparent hover:border-main/50 pb-0.5">status</span>
             <span className="hover:text-text cursor-pointer transition-colors border-b border-transparent hover:border-main/50 pb-0.5">license</span>
        </div>
      </footer>
    </div>
  );
}

