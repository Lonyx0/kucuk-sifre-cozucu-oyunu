
export interface GameSymbol {
  id: string;
  name: string;
  description: string;
  imageUrl: string; // Base64
  assignedNumber: number;
}

export interface Clue {
  symbolIds: string[];
  result: string; // The concatenated numbers, e.g., "4 7"
}

export interface Question {
  symbolIds: string[];
  answer: string;
  options: string[];
}

export interface GameState {
  stage: 'menu' | 'setup' | 'generating' | 'playing' | 'won' | 'lost' | 'coloring';
  symbols: GameSymbol[];
  clues: Clue[];
  question: Question | null;
  selectedAnswer: string | null;
  isAudioPlaying: boolean;
  score: number;
}

export interface LiveConnectionState {
  isConnected: boolean;
  isSpeaking: boolean;
  error: string | null;
}
