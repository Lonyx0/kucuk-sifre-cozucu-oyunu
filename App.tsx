import React, { useState, useCallback, useRef, useEffect } from 'react';
import { GameState, GameSymbol } from './types';
import { generateSymbolImage, generateSymbolName, generateGameLogic, generateSpeech, editSymbolImage, generateColoringPage } from './services/gemini';
import { decodeAudioData } from './services/audioUtils';
import { Pencil, Play, Wand2, RotateCcw, CheckCircle2, Loader2, Gamepad2, Palette, Trash2, Plus, ArrowRight, Trophy, PaintBucket, Eraser, Download } from 'lucide-react';

const INITIAL_SYMBOLS = [
  { id: '1', name: 'Mavi Ayı', description: 'Kırmızı şapkalı sevimli mavi bir ayı' },
  { id: '2', name: 'Hızlı Dino', description: 'Tekerlekli yeşil bir dinozor' },
  { id: '3', name: 'Havalı Zürafa', description: 'Güneş gözlüğü takan bir zürafa' }
];

interface PlayerCharacter {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
}

const COLORS = [
    '#FF0000', '#FF7F00', '#FFFF00', '#00FF00', '#0000FF', '#4B0082', '#9400D3', // Rainbow
    '#000000', '#FFFFFF', '#8B4513', '#FF69B4', '#00FFFF', '#808080' // Extras
];

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>({
    stage: 'menu',
    symbols: [],
    clues: [],
    question: null,
    selectedAnswer: null,
    isAudioPlaying: false,
    score: 0
  });

  const [loadingMsg, setLoadingMsg] = useState('');
  
  // Custom Character Creation State
  const [createdCharacters, setCreatedCharacters] = useState<PlayerCharacter[]>([]);
  const [newCharDescription, setNewCharDescription] = useState('');
  const [isCreatingChar, setIsCreatingChar] = useState(false);

  // Editing State
  const [editingSymbolId, setEditingSymbolId] = useState<string | null>(null);
  const [editPrompt, setEditPrompt] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  // Coloring State
  const [coloringPrompt, setColoringPrompt] = useState('');
  const [coloringImage, setColoringImage] = useState<string | null>(null);
  const [brushColor, setBrushColor] = useState('#FF0000');
  const [isEraser, setIsEraser] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Audio Context for TTS
  const [audioCtx] = useState(() => new (window.AudioContext || (window as any).webkitAudioContext)());

  const playAudio = useCallback(async (text: string) => {
    try {
      setGameState(prev => ({ ...prev, isAudioPlaying: true }));
      const audioData = await generateSpeech(text);
      const ctx = audioCtx;
      
      // Manually decode PCM data because Gemini returns raw Linear16 PCM
      const buffer = await decodeAudioData(audioData, ctx, 24000, 1);
      
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => setGameState(prev => ({ ...prev, isAudioPlaying: false }));
      source.start();
    } catch (e) {
      console.error("TTS Error", e);
      setGameState(prev => ({ ...prev, isAudioPlaying: false }));
    }
  }, [audioCtx]);


  // ---- GAME LOGIC GENERATION ----

  // Shared function to generate logic given a set of prepared symbols (with images/names)
  const startGameWithSymbols = async (selectedSymbols: PlayerCharacter[]) => {
      setLoadingMsg("Yeni gizli şifre oluşturuluyor...");
      setGameState(prev => ({ ...prev, stage: 'generating' }));

      try {
        // Generate Logic
        const logic = await generateGameLogic(selectedSymbols.map(s => ({ id: s.id, name: s.name })));

        // Merge Logic
        const finalSymbols: GameSymbol[] = selectedSymbols.map(sym => {
            const assignment = logic.assignments.find((a: any) => a.name === sym.name);
            return {
                ...sym,
                assignedNumber: assignment ? assignment.number : Math.floor(Math.random() * 9) + 1
            };
        });

        const finalClues = logic.clues.map((c: any) => ({
            symbolIds: c.symbolNames.map((name: string) => finalSymbols.find(s => s.name === name)?.id || ''),
            result: c.result
        }));

        const finalQuestion = {
            symbolIds: logic.question.symbolNames.map((name: string) => finalSymbols.find(s => s.name === name)?.id || ''),
            answer: logic.question.answer,
            options: logic.question.options
        };

        setGameState(prev => ({
            ...prev,
            stage: 'playing',
            symbols: finalSymbols,
            clues: finalClues,
            question: finalQuestion,
            selectedAnswer: null,
            isAudioPlaying: false
        }));
        
        playAudio("Yeni şifre hazır! Bakalım bunu çözebilecek misin?");
      } catch (error) {
        console.error(error);
        setLoadingMsg("Hoppala! Bir şeyler ters gitti. Tekrar dene.");
        setTimeout(() => setGameState(prev => ({ ...prev, stage: 'menu' })), 2000);
      }
  };

  // ---- QUICK PLAY FLOW ----
  const startQuickGame = async () => {
    setGameState(prev => ({ ...prev, stage: 'generating' }));
    setLoadingMsg("Karakterlerin boyanıyor...");

    try {
      // 1. Generate Images for Default Symbols
      const symbolPromises = INITIAL_SYMBOLS.map(async (desc) => {
        const imageUrl = await generateSymbolImage(desc.description);
        return {
          id: desc.id,
          name: desc.name,
          description: desc.description,
          imageUrl
        };
      });

      const generatedSymbols = await Promise.all(symbolPromises);
      await startGameWithSymbols(generatedSymbols);

    } catch (error) {
      console.error(error);
      setGameState(prev => ({ ...prev, stage: 'menu' }));
    }
  };

  // ---- CUSTOM GAME FLOW ----
  const handleAddCharacter = async () => {
      if (!newCharDescription.trim()) return;
      setIsCreatingChar(true);
      try {
          const id = Date.now().toString();
          // Parallel generation for speed
          const [name, imageUrl] = await Promise.all([
              generateSymbolName(newCharDescription),
              generateSymbolImage(newCharDescription)
          ]);

          const newChar: PlayerCharacter = {
              id,
              name,
              description: newCharDescription,
              imageUrl
          };

          setCreatedCharacters(prev => [...prev, newChar]);
          setNewCharDescription('');
      } catch (error) {
          console.error("Failed to create character", error);
          alert("Karakter oluşturulamadı, lütfen tekrar dene.");
      } finally {
          setIsCreatingChar(false);
      }
  };

  const handleDeleteCharacter = (id: string) => {
      setCreatedCharacters(prev => prev.filter(c => c.id !== id));
  };

  const startCustomGame = async () => {
      if (createdCharacters.length < 3) return;

      // Randomly select 3 unique characters
      const shuffled = [...createdCharacters].sort(() => 0.5 - Math.random());
      const selected = shuffled.slice(0, 3);
      
      await startGameWithSymbols(selected);
  };

  // ---- COLORING FLOW ----
  const handleGenerateColoringPage = async () => {
      if (!coloringPrompt.trim()) return;
      setLoadingMsg("Boyama sayfası hazırlanıyor...");
      setGameState(prev => ({ ...prev, stage: 'generating' }));
      
      try {
          const imageUrl = await generateColoringPage(coloringPrompt);
          setColoringImage(imageUrl);
          setGameState(prev => ({ ...prev, stage: 'coloring' }));
      } catch (error) {
          console.error("Failed coloring page", error);
          setGameState(prev => ({ ...prev, stage: 'menu' }));
          alert("Bir hata oluştu. Lütfen tekrar dene.");
      }
  };

  // Canvas Logic
  useEffect(() => {
    if (gameState.stage === 'coloring' && coloringImage && canvasRef.current) {
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const img = new Image();
        img.src = coloringImage;
        img.crossOrigin = "anonymous"; // Important for flood fill to work with getImageData
        img.onload = () => {
            canvas.width = img.width;
            canvas.height = img.height;
            
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0);
        };
    }
  }, [gameState.stage, coloringImage]);

  // FLOOD FILL IMPLEMENTATION
  const floodFill = (ctx: CanvasRenderingContext2D, startX: number, startY: number, hexColor: string) => {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    if (startX < 0 || startX >= w || startY < 0 || startY >= h) return;

    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    // Hex to RGB
    const r = parseInt(hexColor.slice(1, 3), 16);
    const g = parseInt(hexColor.slice(3, 5), 16);
    const b = parseInt(hexColor.slice(5, 7), 16);

    const startPos = (startY * w + startX) * 4;
    const startR = data[startPos];
    const startG = data[startPos + 1];
    const startB = data[startPos + 2];
    const startA = data[startPos + 3];

    // If attempting to fill with exact same color, ignore
    if (startR === r && startG === g && startB === b && startA === 255) return;

    // Tolerance check to handle anti-aliasing (gray pixels near black lines)
    // Matches if pixel is 'similar enough' to the starting pixel
    const tolerance = 60; 
    const matchStart = (pos: number) => {
        const dr = Math.abs(data[pos] - startR);
        const dg = Math.abs(data[pos + 1] - startG);
        const db = Math.abs(data[pos + 2] - startB);
        return dr < tolerance && dg < tolerance && db < tolerance;
    };

    const stack = [startPos];
    const visited = new Uint8Array(w * h); // Keep track of visited pixels to avoid loops/re-processing

    while (stack.length > 0) {
        const pos = stack.pop()!;
        const pixelIndex = pos / 4;
        
        if (visited[pixelIndex]) continue;
        visited[pixelIndex] = 1;

        // Apply Color
        data[pos] = r;
        data[pos + 1] = g;
        data[pos + 2] = b;
        data[pos + 3] = 255;

        // Add neighbors
        // Up
        if (pos >= w * 4) {
            const up = pos - w * 4;
            if (!visited[up / 4] && matchStart(up)) stack.push(up);
        }
        // Down
        if (pos < (h - 1) * w * 4) {
            const down = pos + w * 4;
            if (!visited[down / 4] && matchStart(down)) stack.push(down);
        }
        // Left
        if ((pos / 4) % w !== 0) {
            const left = pos - 4;
            if (!visited[left / 4] && matchStart(left)) stack.push(left);
        }
        // Right
        if (((pos / 4) + 1) % w !== 0) {
            const right = pos + 4;
            if (!visited[right / 4] && matchStart(right)) stack.push(right);
        }
    }

    ctx.putImageData(imageData, 0, 0);
  };

  const handleCanvasClick = (e: React.MouseEvent | React.TouchEvent) => {
      if (!canvasRef.current || !coloringImage) return;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;

      let clientX, clientY;
      if ('touches' in e && e.touches.length > 0) {
          clientX = e.touches[0].clientX;
          clientY = e.touches[0].clientY;
           // Prevent default on touch to stop scrolling/zooming while coloring
          // e.preventDefault(); 
      } else if ('changedTouches' in e && e.changedTouches.length > 0) {
          clientX = e.changedTouches[0].clientX;
          clientY = e.changedTouches[0].clientY;
      } else {
          clientX = (e as React.MouseEvent).clientX;
          clientY = (e as React.MouseEvent).clientY;
      }

      const x = Math.floor((clientX - rect.left) * scaleX);
      const y = Math.floor((clientY - rect.top) * scaleY);

      const fillColorHex = isEraser ? '#FFFFFF' : brushColor;
      
      // 1. Fill Area
      floodFill(ctx, x, y, fillColorHex);

      // 2. Re-draw Outlines (Multiply)
      // This ensures black lines stay crisp on top of the filled color
      const img = new Image();
      img.src = coloringImage;
      img.crossOrigin = "anonymous";
      img.onload = () => {
          ctx.save();
          ctx.globalCompositeOperation = 'multiply';
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          ctx.restore();
      };
  };

  const downloadCanvas = () => {
      if (!canvasRef.current) return;
      const link = document.createElement('a');
      link.download = 'boyamam.png';
      link.href = canvasRef.current.toDataURL();
      link.click();
  };


  // ---- EDITING FLOW ----
  const handleEditImage = async () => {
      if (!editingSymbolId || !editPrompt) return;
      setIsEditing(true);
      const symbol = gameState.symbols.find(s => s.id === editingSymbolId);
      if (symbol) {
          try {
             const newImage = await editSymbolImage(symbol.imageUrl, editPrompt);
             setGameState(prev => ({
                 ...prev,
                 symbols: prev.symbols.map(s => s.id === editingSymbolId ? { ...s, imageUrl: newImage } : s)
             }));
             setEditingSymbolId(null);
             setEditPrompt("");
          } catch (e) {
              console.error("Edit failed", e);
          }
      }
      setIsEditing(false);
  };

  const checkAnswer = (answer: string) => {
      if (!gameState.question) return;
      const isCorrect = answer === gameState.question.answer;
      
      setGameState(prev => ({ 
          ...prev, 
          selectedAnswer: answer,
          stage: isCorrect ? 'won' : 'playing',
          score: isCorrect ? prev.score + 10 : prev.score
      }));

      if (isCorrect) {
          playAudio("Yaşasın! Şifreyi çözdün! Harika iş!");
      } else {
          playAudio("Pek sayılmaz. Tekrar dene!");
      }
  };
  
  const resetGame = () => {
      setGameState({
        stage: 'menu',
        symbols: [],
        clues: [],
        question: null,
        selectedAnswer: null,
        isAudioPlaying: false,
        score: 0
      });
      // Reset coloring state too
      setColoringImage(null);
      setColoringPrompt("");
  };

  const nextLevel = () => {
      startGameWithSymbols(gameState.symbols);
  };

  return (
    <div className="min-h-screen pb-24 bg-yellow-50 text-slate-800 font-sans">
      {/* Header */}
      <header className="bg-white p-4 shadow-sm border-b-4 border-yellow-200 sticky top-0 z-40">
        <div className="max-w-4xl mx-auto flex justify-between items-center">
            <div 
              className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
              onClick={resetGame}
            >
                <div className="bg-yellow-400 p-2 rounded-lg text-white">
                    <Wand2 className="w-6 h-6" />
                </div>
                <h1 className="text-2xl font-bold text-blue-900 tracking-tight hidden md:block">Küçük Şifre Çözücü</h1>
                <h1 className="text-xl font-bold text-blue-900 tracking-tight md:hidden">Şifre Çözücü</h1>
            </div>
            
            <div className="flex items-center gap-4">
                {/* Score Display */}
                <div className="flex items-center gap-2 bg-yellow-100 px-3 py-1.5 md:px-4 md:py-2 rounded-full border border-yellow-300 shadow-sm">
                    <Trophy className="w-4 h-4 md:w-5 md:h-5 text-yellow-600 fill-yellow-600" />
                    <span className="font-bold text-yellow-800 text-sm md:text-base">{gameState.score} Puan</span>
                </div>

                {gameState.stage !== 'menu' && (
                    <button onClick={resetGame} className="text-sm font-semibold text-gray-500 hover:text-blue-500 flex items-center gap-1">
                        <RotateCcw className="w-4 h-4" /> <span className="hidden md:inline">Menüye Dön</span>
                    </button>
                )}
            </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 md:p-6">
        
        {/* MENU STAGE */}
        {gameState.stage === 'menu' && (
           <div className="flex flex-col items-center justify-center py-8 animate-fade-in space-y-12">
               <div className="text-center space-y-4">
                   <h2 className="text-4xl md:text-5xl font-black text-indigo-900">Hoş Geldin Küçük Ajan! 🕵️‍♂️</h2>
                   <p className="text-xl text-indigo-600 font-medium">Bugün hangi maceraya atılmak istersin?</p>
               </div>

               <div className="grid md:grid-cols-3 gap-6 w-full max-w-4xl">
                   {/* Play Now Button */}
                   <button 
                      onClick={startQuickGame}
                      className="group flex flex-col items-center p-6 bg-white rounded-3xl shadow-xl border-4 border-green-100 hover:border-green-400 hover:shadow-2xl hover:-translate-y-2 transition-all duration-300"
                   >
                       <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                           <Gamepad2 className="w-10 h-10 text-green-600" />
                       </div>
                       <h3 className="text-xl font-bold text-gray-800 mb-2">Hemen Oyna</h3>
                       <p className="text-center text-gray-500 text-sm">Hazır karakterlerle hızlıca şifre çöz.</p>
                   </button>

                   {/* Create Character Button */}
                   <button 
                      onClick={() => setGameState(prev => ({ ...prev, stage: 'setup' }))}
                      className="group flex flex-col items-center p-6 bg-white rounded-3xl shadow-xl border-4 border-purple-100 hover:border-purple-400 hover:shadow-2xl hover:-translate-y-2 transition-all duration-300"
                   >
                       <div className="w-20 h-20 bg-purple-100 rounded-full flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                           <Palette className="w-10 h-10 text-purple-600" />
                       </div>
                       <h3 className="text-xl font-bold text-gray-800 mb-2">Karakter Yarat</h3>
                       <p className="text-center text-gray-500 text-sm">Kendi karakterlerini tasarla.</p>
                   </button>

                   {/* Coloring Book Button */}
                   <button 
                      onClick={() => setGameState(prev => ({ ...prev, stage: 'coloring' }))}
                      className="group flex flex-col items-center p-6 bg-white rounded-3xl shadow-xl border-4 border-pink-100 hover:border-pink-400 hover:shadow-2xl hover:-translate-y-2 transition-all duration-300"
                   >
                       <div className="w-20 h-20 bg-pink-100 rounded-full flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                           <PaintBucket className="w-10 h-10 text-pink-600" />
                       </div>
                       <h3 className="text-xl font-bold text-gray-800 mb-2">Boyama Yap</h3>
                       <p className="text-center text-gray-500 text-sm">Hayalindeki resmi oluştur ve boya.</p>
                   </button>
               </div>
           </div>
        )}

        {/* SETUP STAGE */}
        {gameState.stage === 'setup' && (
          <div className="space-y-8 animate-fade-in">
            <div className="flex items-center gap-4">
                 <button 
                   onClick={() => setGameState(prev => ({ ...prev, stage: 'menu' }))}
                   className="text-gray-400 hover:text-gray-600 font-bold"
                 >
                     ← Geri
                 </button>
                 <div className="flex-1 text-center">
                    <h2 className="text-3xl font-bold text-indigo-900">Kendi Ekibini Kur!</h2>
                 </div>
            </div>
            
            {/* Input Area */}
            <div className="bg-white p-6 rounded-3xl shadow-lg border-2 border-indigo-100">
                <div className="flex flex-col md:flex-row gap-4 items-start md:items-end">
                    <div className="flex-1 w-full">
                        <label className="block text-sm font-bold text-gray-500 mb-2 ml-1">Karakterini Tarif Et</label>
                        <textarea 
                            value={newCharDescription}
                            onChange={(e) => setNewCharDescription(e.target.value)}
                            placeholder="Örn: Uçan kaykaylı, turuncu gözlüklü bir kedi..."
                            className="w-full bg-indigo-50 border-2 border-indigo-100 rounded-2xl p-4 text-gray-700 focus:ring-2 focus:ring-indigo-300 focus:border-indigo-300 outline-none resize-none transition-all"
                            rows={2}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handleAddCharacter();
                                }
                            }}
                        />
                    </div>
                    <button 
                        onClick={handleAddCharacter}
                        disabled={!newCharDescription.trim() || isCreatingChar}
                        className="w-full md:w-auto px-8 py-5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                        {isCreatingChar ? <Loader2 className="w-6 h-6 animate-spin" /> : <Plus className="w-6 h-6" />}
                        {isCreatingChar ? 'Oluşturuluyor...' : 'Oluştur'}
                    </button>
                </div>
            </div>

            {/* Created Characters Grid */}
            {createdCharacters.length > 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
                    {createdCharacters.map((char) => (
                        <div key={char.id} className="relative group bg-white p-3 pb-4 rounded-2xl shadow-md border-2 border-white hover:border-indigo-200 transition-all">
                            <button 
                                onClick={() => handleDeleteCharacter(char.id)}
                                className="absolute -top-2 -right-2 bg-red-100 text-red-500 p-1.5 rounded-full hover:bg-red-500 hover:text-white transition-colors z-10"
                            >
                                <Trash2 className="w-4 h-4" />
                            </button>
                            <div className="bg-gray-100 rounded-xl overflow-hidden aspect-square mb-3 relative">
                                <img src={char.imageUrl} alt={char.name} className="w-full h-full object-cover" />
                            </div>
                            <h3 className="text-center font-bold text-indigo-900 text-lg leading-tight">{char.name}</h3>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="text-center py-10 text-gray-400">
                    <p>Henüz hiç karakterin yok.</p>
                </div>
            )}

            <div className="fixed bottom-0 left-0 right-0 bg-white/80 backdrop-blur-md p-4 border-t border-gray-200 flex justify-center z-20">
                <button 
                    onClick={startCustomGame}
                    disabled={createdCharacters.length < 3}
                    className="px-10 py-4 text-lg font-bold text-white bg-green-500 rounded-full hover:bg-green-600 shadow-xl disabled:opacity-50 disabled:bg-gray-400 flex items-center gap-2"
                >
                    {createdCharacters.length < 3 ? `3 Karakter Gerekli (${createdCharacters.length}/3)` : <>Oyunu Başlat <Play className="w-5 h-5" /></>}
                </button>
            </div>
            <div className="h-20"></div>
          </div>
        )}

        {/* COLORING STAGE */}
        {gameState.stage === 'coloring' && !coloringImage && (
             <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-6 animate-fade-in">
                 <div className="bg-white p-8 rounded-[2rem] shadow-2xl border-4 border-pink-100 max-w-lg w-full text-center">
                     <div className="w-20 h-20 bg-pink-100 rounded-full flex items-center justify-center mx-auto mb-6">
                         <PaintBucket className="w-10 h-10 text-pink-600" />
                     </div>
                     <h2 className="text-3xl font-black text-gray-800 mb-2">Sihirli Boyama Kitabı</h2>
                     <p className="text-gray-500 mb-6">Nasıl bir resim boyamak istersin?</p>
                     
                     <textarea
                        value={coloringPrompt}
                        onChange={(e) => setColoringPrompt(e.target.value)}
                        placeholder="Örn: Uzayda dondurma yiyen mutlu bir astronot..."
                        className="w-full bg-pink-50 border-2 border-pink-200 rounded-2xl p-4 text-gray-700 focus:ring-2 focus:ring-pink-400 focus:border-pink-400 outline-none resize-none mb-6 text-lg"
                        rows={3}
                     />
                     
                     <button 
                        onClick={handleGenerateColoringPage}
                        disabled={!coloringPrompt.trim()}
                        className="w-full py-4 bg-pink-500 hover:bg-pink-600 text-white font-bold rounded-2xl shadow-lg transition-transform hover:scale-[1.02] flex items-center justify-center gap-2 text-lg disabled:opacity-50"
                     >
                         <Wand2 className="w-6 h-6" /> Resmimi Oluştur!
                     </button>
                 </div>
             </div>
        )}

        {gameState.stage === 'coloring' && coloringImage && (
             <div className="animate-fade-in flex flex-col md:flex-row gap-6 items-start justify-center">
                 {/* Tools Panel */}
                 <div className="bg-white p-4 rounded-3xl shadow-xl border-2 border-gray-100 flex flex-row md:flex-col gap-4 items-center w-full md:w-auto overflow-x-auto shrink-0">
                     
                     <div className="flex md:flex-col gap-2">
                        <button 
                            onClick={() => setIsEraser(false)} 
                            className={`p-3 rounded-xl transition-all ${!isEraser ? 'bg-indigo-100 text-indigo-600 ring-2 ring-indigo-400' : 'hover:bg-gray-100'}`}
                            title="Boya Kovası"
                        >
                            <PaintBucket className="w-6 h-6" />
                        </button>
                        <button 
                            onClick={() => setIsEraser(true)} 
                            className={`p-3 rounded-xl transition-all ${isEraser ? 'bg-indigo-100 text-indigo-600 ring-2 ring-indigo-400' : 'hover:bg-gray-100'}`}
                            title="Silgi (Beyaz Boya)"
                        >
                            <Eraser className="w-6 h-6" />
                        </button>
                     </div>

                     <div className="h-px w-full bg-gray-200 hidden md:block"></div>

                     {/* Actions */}
                     <button onClick={downloadCanvas} className="p-3 hover:bg-green-100 text-green-600 rounded-xl" title="Kaydet">
                         <Download className="w-6 h-6" />
                     </button>
                     <button onClick={() => { setColoringImage(null); setColoringPrompt(""); }} className="p-3 hover:bg-red-100 text-red-600 rounded-xl" title="Çık">
                         <RotateCcw className="w-6 h-6" />
                     </button>
                 </div>

                 {/* Canvas Area */}
                 <div className="relative bg-white rounded-lg shadow-2xl border-4 border-gray-800 overflow-hidden cursor-crosshair touch-none">
                     <canvas
                        ref={canvasRef}
                        onClick={handleCanvasClick}
                        className="block max-w-full h-auto"
                     />
                 </div>

                 {/* Color Palette */}
                 <div className="bg-white p-4 rounded-3xl shadow-xl border-2 border-gray-100 grid grid-cols-5 md:grid-cols-2 gap-4 w-full md:w-auto shrink-0">
                     {COLORS.map(color => (
                         <button
                            key={color}
                            onClick={() => { setBrushColor(color); setIsEraser(false); }}
                            className={`w-10 h-10 rounded-full border-2 shadow-sm transition-transform hover:scale-110 ${brushColor === color && !isEraser ? 'ring-4 ring-offset-2 ring-indigo-400 scale-110' : 'border-gray-100'}`}
                            style={{ backgroundColor: color }}
                         />
                     ))}
                 </div>
             </div>
        )}

        {/* LOADING STAGE */}
        {gameState.stage === 'generating' && (
            <div className="flex flex-col items-center justify-center py-20 text-center space-y-6">
                <div className="relative">
                    <div className="absolute inset-0 bg-yellow-200 rounded-full animate-ping opacity-75"></div>
                    <div className="relative bg-yellow-400 p-6 rounded-full shadow-lg">
                        <Wand2 className="w-12 h-12 text-white animate-spin-slow" />
                    </div>
                </div>
                <h3 className="text-2xl font-bold text-indigo-900 animate-pulse">{loadingMsg}</h3>
            </div>
        )}

        {/* GAME STAGE */}
        {(gameState.stage === 'playing' || gameState.stage === 'won' || gameState.stage === 'lost') && (
            <div className="space-y-8 animate-fade-in">
                
                {/* 1. Symbols Strip */}
                <div className="bg-white rounded-3xl p-6 shadow-xl border-b-8 border-indigo-100">
                    <h3 className="text-center text-indigo-900 font-bold text-xl mb-6 flex items-center justify-center gap-2">
                        <Wand2 className="w-5 h-5 text-yellow-500" /> Gizli Sembollerin
                    </h3>
                    <div className="flex justify-center gap-4 md:gap-8 overflow-x-auto pb-2">
                        {gameState.symbols.map(sym => (
                            <div key={sym.id} className="relative group shrink-0 w-24 md:w-32">
                                <div className="bg-gray-100 rounded-2xl overflow-hidden aspect-square border-4 border-white shadow-md group-hover:shadow-lg transition-all">
                                    <img src={sym.imageUrl} alt={sym.name} className="w-full h-full object-cover" />
                                </div>
                                <div className="text-center mt-2 font-bold text-indigo-900 text-sm md:text-base">{sym.name}</div>
                                <button 
                                    onClick={() => { setEditingSymbolId(sym.id); setEditPrompt(""); }}
                                    className="absolute -top-2 -right-2 bg-white text-indigo-600 p-1.5 rounded-full shadow-md border border-indigo-100 hover:bg-indigo-50"
                                    title="Resmi Düzenle"
                                >
                                    <Pencil className="w-3 h-3" />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>

                {/* 2. Clues Area */}
                <div className="grid md:grid-cols-2 gap-6">
                    <div className="bg-blue-50 rounded-3xl p-6 border-2 border-blue-100">
                        <h3 className="text-blue-900 font-bold text-lg mb-4 flex items-center gap-2">
                            <CheckCircle2 className="w-5 h-5 text-blue-500" /> İpuçları
                        </h3>
                        <div className="space-y-4">
                            {gameState.clues.map((clue, idx) => (
                                <div key={idx} className="flex items-center bg-white rounded-xl p-3 shadow-sm justify-between">
                                    <div className="flex items-center gap-2">
                                        {clue.symbolIds.map((sid, i) => {
                                            const sym = gameState.symbols.find(s => s.id === sid);
                                            return sym ? (
                                                <img key={i} src={sym.imageUrl} className="w-10 h-10 rounded-lg bg-gray-100 border border-gray-200" alt={sym.name} />
                                            ) : null;
                                        })}
                                    </div>
                                    <div className="text-2xl font-black text-blue-500 tracking-widest">{clue.result}</div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* 3. Question Area */}
                    <div className="bg-yellow-50 rounded-3xl p-6 border-2 border-yellow-100 flex flex-col justify-between">
                         <div>
                            <h3 className="text-yellow-900 font-bold text-lg mb-4 flex items-center gap-2">
                                <span className="bg-yellow-400 text-white w-6 h-6 rounded-full flex items-center justify-center text-sm">?</span>
                                Soru
                            </h3>
                            <div className="flex items-center justify-center gap-3 bg-white rounded-2xl p-6 shadow-sm mb-6">
                                {gameState.question?.symbolIds.map((sid, i) => {
                                    const sym = gameState.symbols.find(s => s.id === sid);
                                    return sym ? (
                                        <div key={i} className="relative">
                                            <img src={sym.imageUrl} className="w-16 h-16 md:w-20 md:h-20 rounded-xl bg-gray-100 shadow-inner" alt={sym.name} />
                                        </div>
                                    ) : null;
                                })}
                                <div className="text-4xl font-black text-gray-300">= ?</div>
                            </div>
                        </div>

                        {/* Options */}
                        <div className="grid grid-cols-3 gap-3">
                            {gameState.question?.options.map((opt, idx) => {
                                const isSelected = gameState.selectedAnswer === opt;
                                const isCorrect = opt === gameState.question?.answer;
                                const showResult = gameState.selectedAnswer !== null;
                                
                                let btnClass = "py-4 text-2xl font-black rounded-xl border-b-4 transition-all active:border-b-0 active:translate-y-1 ";
                                if (showResult) {
                                    if (isSelected && isCorrect) btnClass += "bg-green-500 border-green-700 text-white";
                                    else if (isSelected && !isCorrect) btnClass += "bg-red-500 border-red-700 text-white";
                                    else btnClass += "bg-white border-gray-200 text-gray-400 opacity-50";
                                } else {
                                    btnClass += "bg-white border-gray-200 text-gray-700 hover:border-yellow-300 hover:bg-yellow-50";
                                }

                                return (
                                    <button 
                                        key={idx}
                                        disabled={showResult}
                                        onClick={() => checkAnswer(opt)}
                                        className={btnClass}
                                    >
                                        {opt}
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                </div>
            </div>
        )}
      </main>

      {/* SUCCESS MODAL (Centered Overlay) */}
      {gameState.stage === 'won' && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-300">
            <div className="bg-white rounded-[2rem] p-8 md:p-10 shadow-2xl text-center max-w-md w-full border-8 border-green-100 relative overflow-hidden">
                {/* Confetti-ish background decoration */}
                <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-green-400 via-yellow-400 to-blue-400"></div>
                
                <div className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner">
                    <Trophy className="w-12 h-12 text-green-600" />
                </div>
                
                <h2 className="text-4xl md:text-5xl font-black text-green-600 mb-2 tracking-tight">BAŞARDIN!</h2>
                <p className="text-gray-400 font-bold text-lg mb-6">Harika İş Çıkardın! 🎉</p>

                <div className="bg-green-50 rounded-2xl p-4 mb-8 border border-green-100">
                    <p className="text-green-800 font-black text-3xl mb-1">+10</p>
                    <p className="text-green-600 font-medium text-sm uppercase tracking-wide">Puan Kazandın</p>
                </div>
                
                <button 
                    onClick={nextLevel}
                    className="w-full py-4 bg-green-500 hover:bg-green-600 text-white font-black text-xl rounded-2xl shadow-xl hover:shadow-green-200/50 hover:-translate-y-1 transition-all flex items-center justify-center gap-2 group"
                >
                    Sonraki Oyun <ArrowRight className="w-6 h-6 group-hover:translate-x-1 transition-transform" />
                </button>
            </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingSymbolId && (
          <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl">
                  <h3 className="text-xl font-bold text-gray-800 mb-4">Sihirli Düzenleme ✨</h3>
                  <div className="flex gap-4 mb-4">
                      {gameState.symbols.find(s => s.id === editingSymbolId) && (
                          <img 
                            src={gameState.symbols.find(s => s.id === editingSymbolId)!.imageUrl} 
                            className="w-24 h-24 rounded-xl bg-gray-100 object-cover"
                            alt="To edit"
                          />
                      )}
                      <textarea
                        value={editPrompt}
                        onChange={(e) => setEditPrompt(e.target.value)}
                        placeholder="'Mor yap' veya 'Şapka ekle' yaz..."
                        className="flex-1 bg-gray-50 rounded-xl p-3 text-sm resize-none focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                  </div>
                  <div className="flex justify-end gap-3">
                      <button 
                        onClick={() => setEditingSymbolId(null)}
                        className="px-4 py-2 text-gray-500 font-bold hover:bg-gray-100 rounded-lg"
                      >
                          İptal
                      </button>
                      <button 
                        onClick={handleEditImage}
                        disabled={isEditing || !editPrompt}
                        className="px-6 py-2 bg-indigo-600 text-white font-bold rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
                      >
                          {isEditing && <Loader2 className="w-4 h-4 animate-spin" />}
                          {isEditing ? 'Boyanıyor...' : 'Sihri Uygula'}
                      </button>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
};

export default App;