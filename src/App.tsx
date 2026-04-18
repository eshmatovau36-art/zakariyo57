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
      <header className="w-full max-w-5xl flex items-center justify-between mb-16">
        <div className="flex items-center gap-3">
          <Keyboard className="w-8 h-8 text-main" />
          <h1 className="text-2xl font-bold font-mono tracking-tighter text-text">monkeytypenice</h1>
        </div>
        
        <nav className="flex items-center gap-6 text-sub">
          <div className="flex items-center gap-2 hover:text-text cursor-pointer transition-colors group">
            <Keyboard className="w-5 h-5 group-hover:text-main" />
            <span className="text-sm font-medium">test</span>
          </div>
          <div className="flex items-center gap-2 hover:text-text cursor-pointer transition-colors group">
            <Trophy className="w-5 h-5 group-hover:text-main" />
            <span className="text-sm font-medium">leaderboard</span>
          </div>
          <div className="flex items-center gap-2 hover:text-text cursor-pointer transition-colors group">
             <Activity className="w-5 h-5 group-hover:text-main" />
            <span className="text-sm font-medium">about</span>
          </div>
          <Settings className="w-5 h-5 hover:text-main cursor-pointer transition-colors" />
        </nav>
      </header>

      <main className="w-full max-w-5xl flex-1 flex flex-col transition-all duration-500">
        <AnimatePresence mode="wait">
          {gameState !== "finished" ? (
            <motion.div 
              key="test"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="flex-1 flex flex-col items-center justify-center gap-8"
            >
              {/* Settings selectors */}
              {gameState === "start" && (
                <div className="flex flex-col items-center gap-4 mb-8">
                  <div className="flex items-center gap-4 bg-black/20 rounded-xl p-2 px-4">
                    <div className="flex items-center gap-2 px-3 border-r border-sub/30">
                      <Sparkles className="w-4 h-4 text-sub" />
                      {MODES.map(m => (
                        <button 
                          key={m} 
                          onClick={() => setMode(m as GameMode)}
                          className={cn(
                            "text-sm font-medium transition-all px-3 py-1 rounded-md capitalize",
                            mode === m ? "text-main" : "text-sub hover:text-text"
                          )}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    
                    <div className={cn(
                      "flex items-center gap-2 px-3 border-r border-sub/30 transition-opacity",
                      mode === "quote" ? "opacity-30 pointer-events-none" : "opacity-100"
                    )}>
                      <Clock className="w-4 h-4 text-sub" />
                      {TIME_OPTIONS.map(time => (
                        <button 
                          key={time} 
                          onClick={() => setTestTime(time)}
                          className={cn(
                            "text-sm font-medium transition-colors px-2 py-1 rounded-md",
                            testTime === time ? "text-main" : "text-sub hover:text-text"
                          )}
                        >
                          {time}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 px-3">
                      <Languages className="w-4 h-4 text-sub" />
                      {Object.keys(WORD_LISTS).map(lang => (
                        <button 
                          key={lang} 
                          onClick={() => setLanguage(lang)}
                          className={cn(
                            "text-sm font-medium transition-colors px-2 py-1 rounded-md capitalize",
                            language === lang ? "text-main" : "text-sub hover:text-text"
                          )}
                        >
                          {lang}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Timer Display */}
              {gameState === "playing" && (
                 <div className="text-3xl font-mono text-main mb-4">
                   {mode === "quote" ? `${currentWordIndex}/${words.length}` : timeLeft}
                 </div>
              )}

              {/* Typing Area */}
              <div 
                className="relative w-full overflow-hidden min-h-[140px] flex items-center justify-center"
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
                              className="absolute bg-main w-0.5 h-full left-0 z-10"
                              style={{ left: `${currentInput.length * 0.62}em` }} // Slightly adjusted for Mono font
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

              <button 
                onClick={resetTest}
                className="mt-8 p-3 rounded-full hover:bg-sub/10 text-sub hover:text-main transition-all group"
              >
                <RotateCcw className="w-6 h-6 group-active:rotate-180 transition-transform duration-300" />
              </button>
            </motion.div>
          ) : (
            <motion.div 
              key="results"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex-1 flex flex-col gap-12"
            >
              <div className="grid grid-cols-4 gap-8">
                <div className="flex flex-col gap-1">
                  <span className="text-sub text-sm font-mono uppercase tracking-widest">wpm</span>
                  <span className="text-6xl font-bold text-main">{stats.wpm}</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-sub text-sm font-mono uppercase tracking-widest">accuracy</span>
                  <span className="text-6xl font-bold text-main">{stats.accuracy}%</span>
                </div>
                <div className="flex flex-col gap-1">
                   <span className="text-sub text-sm font-mono uppercase tracking-widest">raw</span>
                  <span className="text-3xl font-bold text-sub">{stats.rawWpm}</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-sub text-sm font-mono uppercase tracking-widest">characters</span>
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-bold text-text">{stats.characters}</span>
                    <span className="text-sub text-xs">({stats.errors} errors)</span>
                  </div>
                </div>
              </div>

              <div className="w-full h-64 bg-black/10 rounded-2xl p-4">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={history}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#64666920" />
                    <XAxis 
                      dataKey="second" 
                      stroke="#646669" 
                      fontSize={12} 
                      tickLine={false} 
                      axisLine={false} 
                    />
                    <YAxis 
                      stroke="#646669" 
                      fontSize={12} 
                      tickLine={false} 
                      axisLine={false} 
                    />
                    <Tooltip 
                      contentStyle={{ backgroundColor: "#1e1e1e", border: "none", borderRadius: "12px", color: "#d1d0c5" }}
                      itemStyle={{ color: "#e2b714" }}
                    />
                    <Line 
                      type="monotone" 
                      dataKey="wpm" 
                      stroke="#e2b714" 
                      strokeWidth={3} 
                      dot={false}
                      animationDuration={1500}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="flex justify-center gap-8">
                <button 
                  onClick={resetTest}
                  className="flex items-center gap-3 px-8 py-3 bg-sub/10 hover:bg-sub/20 text-text rounded-xl transition-all font-medium"
                >
                  <RotateCcw className="w-5 h-5" />
                  Try Again
                </button>
                <button className="flex items-center gap-3 px-8 py-3 border border-sub/30 hover:border-main text-text rounded-xl transition-all font-medium">
                  <BarChart2 className="w-5 h-5" />
                  Detailed Stats
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-5xl mt-16 flex items-center justify-between text-sub text-xs font-mono">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="bg-sub/20 px-1.5 py-0.5 rounded text-text">tab</span>
            <span>+</span>
            <span className="bg-sub/20 px-1.5 py-0.5 rounded text-text">enter</span>
            <span>- restart test</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="bg-sub/20 px-1.5 py-0.5 rounded text-text">esc</span>
            <span>- settings</span>
          </div>
        </div>
        <div className="flex items-center gap-4">
             <span className="hover:text-text cursor-pointer transition-colors">v1.0.0</span>
             <span className="hover:text-text cursor-pointer transition-colors">support</span>
             <span className="hover:text-text cursor-pointer transition-colors">github</span>
        </div>
      </footer>
    </div>
  );
}

