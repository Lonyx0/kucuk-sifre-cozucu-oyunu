import { GoogleGenAI, Type, Modality } from "@google/genai";
import { GameSymbol, Clue, Question } from "../types";

const apiKey = process.env.API_KEY || '';
const ai = new GoogleGenAI({ apiKey });

// 0. Generate Name for a Symbol (New)
export const generateSymbolName = async (description: string): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `Create a fun, cute, short (1-2 words) name in Turkish for a character described as: "${description}". For a preschool game. Just the name, nothing else.`,
    });
    return response.text?.trim() || "Gizemli Kahraman";
  } catch (error) {
    console.error("Name generation failed:", error);
    return "Sevimli Arkadaş";
  }
}

// 1. Generate Image for a Symbol
export const generateSymbolImage = async (description: string): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: `Create a cute, simple, cartoon-style illustration of a ${description} for a preschool game. White background, clear lines, vivid colors. Single object center frame.`,
    });

    // Check for inline data in parts
    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData && part.inlineData.data) {
           return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
        }
      }
    }
    throw new Error("No image generated");
  } catch (error) {
    console.error("Image generation failed:", error);
    // Return a fallback placeholder if generation fails, to keep app running
    return `https://picsum.photos/seed/${encodeURIComponent(description)}/300/300`;
  }
};

// 1.5 Generate Coloring Page (New)
export const generateColoringPage = async (description: string): Promise<string> => {
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash-image',
            contents: `Create a black and white coloring page for a preschool child. Subject: ${description}. 
            Style: Thick clean black outlines, white background, no shading, no grayscale, no colors. High contrast line art.`,
        });

        const parts = response.candidates?.[0]?.content?.parts;
        if (parts) {
            for (const part of parts) {
                if (part.inlineData && part.inlineData.data) {
                    return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
                }
            }
        }
        throw new Error("No coloring page generated");
    } catch (error) {
        console.error("Coloring page generation failed:", error);
        throw error;
    }
}

// 2. Edit Image (New Requirement)
export const editSymbolImage = async (base64Image: string, prompt: string): Promise<string> => {
    // Remove header for API
    const base64Data = base64Image.split(',')[1];
    
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash-image',
            contents: {
                parts: [
                    {
                        text: prompt
                    },
                    {
                        inlineData: {
                            mimeType: 'image/png',
                            data: base64Data
                        }
                    }
                ]
            }
        });
         const parts = response.candidates?.[0]?.content?.parts;
         if (parts) {
             for (const part of parts) {
                 if (part.inlineData && part.inlineData.data) {
                     return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
                 }
             }
         }
         throw new Error("No edited image returned");
    } catch (error) {
        console.error("Image editing failed:", error);
        throw error;
    }
}

// 3. Generate Game Logic (Numbers, Clues)
export const generateGameLogic = async (symbols: { id: string, name: string }[]) => {
  const symbolNames = symbols.map(s => s.name).join(', ');
  
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: `
      You are a game logic engine for a preschool puzzle game.
      Input Symbols: [${symbolNames}]
      
      Task:
      1. Assign a unique digit (1-9) to each symbol.
      2. Generate 3 clues. Each clue MUST show EXACTLY 3 symbols and their corresponding digits concatenated (e.g., Bear=4, Cat=2, Dog=1 -> "4 2 1").
      3. Generate a Question with 3 symbols.
         CRITICAL REQUIREMENT: The sequence of symbols in the Question MUST be DIFFERENT from any of the sequences provided in the 3 clues. The answer must be deduced, not copied directly from a clue.
      4. Generate 3 Answer Options (1 correct, 2 wrong similar numbers).
      
      Output JSON strictly.
    `,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          assignments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                number: { type: Type.INTEGER }
              }
            }
          },
          clues: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                symbolNames: { type: Type.ARRAY, items: { type: Type.STRING } },
                result: { type: Type.STRING }
              }
            }
          },
          question: {
            type: Type.OBJECT,
            properties: {
              symbolNames: { type: Type.ARRAY, items: { type: Type.STRING } },
              answer: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } }
            }
          }
        }
      }
    }
  });

  if (response.text) {
      return JSON.parse(response.text);
  }
  throw new Error("Failed to generate game logic");
};

// 4. TTS Service
export const generateSpeech = async (text: string): Promise<Uint8Array> => {
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: {
      parts: [{ text }]
    },
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Puck' } // 'Puck' sounds playful/child-friendly
        }
      }
    }
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) throw new Error("No audio generated");
  
  // Base64 to ArrayBuffer for decoding in the main thread
  const binaryString = atob(base64Audio);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

// Export the AI instance for Live API usage in components
export const getAiInstance = () => ai;