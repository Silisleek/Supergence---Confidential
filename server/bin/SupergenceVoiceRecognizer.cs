using System;
using System.IO;
using System.Speech.Recognition;

namespace Supergence {
    class Program {
        static int Main(string[] args) {
            if (args.Length == 0) {
                Console.Error.WriteLine("Error: Missing WAV file path argument.");
                return 1;
            }

            string wavPath = args[0];
            if (!File.Exists(wavPath)) {
                Console.Error.WriteLine("Error: WAV file does not exist: " + wavPath);
                return 2;
            }

            try {
                using (var engine = new SpeechRecognitionEngine()) {
                    engine.SetInputToWaveFile(wavPath);
                    var dictationGrammar = new DictationGrammar();
                    engine.LoadGrammar(dictationGrammar);

                    // Recognize speech up to 60 seconds
                    var result = engine.Recognize(TimeSpan.FromSeconds(60));
                    if (result != null && !string.IsNullOrWhiteSpace(result.Text)) {
                        Console.WriteLine(result.Text.Trim());
                        return 0;
                    }

                    // Return empty string if no speech recognized
                    Console.WriteLine("");
                    return 0;
                }
            } catch (Exception ex) {
                Console.Error.WriteLine("Recognition Exception: " + ex.Message);
                return 3;
            }
        }
    }
}
