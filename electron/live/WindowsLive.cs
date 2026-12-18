using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Speech.Recognition;
using System.Speech.AudioFormat;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static partial class WindowsLive {
    public class Request {
        public string op {get;set;}
        public int number {get;set;}
        public string app {get;set;}
        public string text {get;set;}
        public string id {get;set;}
        public string title {get;set;}
        public uint? stamp {get;set;}
        public string key {get;set;}
        public string position {get;set;}
        public bool automatic {get;set;}
    }
    public class Target {
        public string id, title, app;
    }
    delegate bool Visit(IntPtr h, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(Visit callback, IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int command);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr order, int x, int y, int w, int height, int flags);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect rect);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Input input);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder title, int len);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Visit callback, IntPtr data);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder name, int len);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, string text, uint flags, uint ms, out IntPtr result);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, StringBuilder text, uint flags, uint ms, out IntPtr result);
    struct Rect { public int left, top, right, bottom; }
    struct Input { public uint size, time; }
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 2000000 };
    static readonly Dictionary<string,string> Programs = new Dictionary<string,string> {
        {"Notepad","notepad.exe"}, {"Calculator","calc.exe"}, {"Paint","mspaint.exe"}
    };
    static uint LastInput() {
        Input i = new Input {size=8};
        if (!GetLastInputInfo(ref i)) throw new InvalidOperationException();
        return i.time;
    }
    static uint initial;
    static void CheckInput() {
        if (LastInput()!=initial) throw new ApplicationException("Manual input detected. Review again to continue.");
    }
    static Target Inspect(IntPtr h) {
        if (!IsWindowVisible(h)) return null;
        var title = new StringBuilder(256);
        if (GetWindowText(h,title,title.Capacity)==0 || title.Length>=255) return null;
        int pid;
        GetWindowThreadProcessId(h, out pid);
        try {
            using (var p=Process.GetProcessById(pid)) {
                var name=p.ProcessName;
                if (new[]{"ShellExperienceHost","StartMenuExperienceHost","SearchHost","LockApp","CredentialUIBroker","consent","LogonUI","SecurityHealthHost"}.Contains(name,StringComparer.OrdinalIgnoreCase)) return null;
                return new Target {id=h.ToInt64()+"-"+pid+"-"+p.StartTime.ToFileTimeUtc(),app=name,title=title.ToString()};
            }
        } catch { return null; }
    }
    static Dictionary<IntPtr,Target> Windows() {
        var found = new Dictionary<IntPtr,Target>();
        EnumWindows((h,data)=>{
            Target t=Inspect(h);
            if (t!=null) found[h]=t;
            return found.Count<100;
        },IntPtr.Zero);
        return found;
    }
    static bool Wait(Func<bool> ready,int ms) {
        var clock=Stopwatch.StartNew();
        do {
            if (ready()) return true;
            Thread.Sleep(40);
        } while(clock.ElapsedMilliseconds<ms);
        return false;
    }
    static bool Matches(string app,Target t) {
        var name=t.app.ToLowerInvariant();
        if (app=="Notepad") return name=="notepad";
        if (app=="Paint") return name=="mspaint";
        return app=="Calculator" && (name=="calculatorapp" || name=="calculator" ||
            (name=="applicationframehost" && t.title=="Calculator"));
    }
    static bool Untitled(Target target) {
        if(target==null || !Matches("Notepad",target)) return false;
        return target.title=="Untitled - Notepad" || target.title=="Untitled – Notepad" || target.title=="Untitled";
    }
    static object Launch(Request r) {
        if(!Programs.ContainsKey(r.app) || (r.op=="note" && r.app!="Notepad")) throw new InvalidOperationException();
        var old = Windows();
        var path = Path.Combine(Environment.SystemDirectory,Programs[r.app]);
        if (!File.Exists(path)) throw new ApplicationException("This app is not installed.");
        CheckInput();
        Process.Start(new ProcessStartInfo(path){UseShellExecute=false});
        IntPtr h=IntPtr.Zero;
        Target t=null;
        if(!Wait(()=>{
            if(r.op=="open" && String.IsNullOrEmpty(r.position)) {
                var foreground=GetForegroundWindow();
                var current=Inspect(foreground);
                if(current!=null && !IsIconic(foreground) && Matches(r.app,current)) {
                    h=foreground;
                    t=current;
                    return true;
                }
            }
            var candidates=Windows().Where(w=>Matches(r.app,w.Value) && !old.ContainsKey(w.Key)).ToList();
            if (candidates.Count!=1) return false;
            h=candidates[0].Key;
            t=candidates[0].Value;
            return r.op!="note" || Untitled(t);
        },6500)) throw new ApplicationException("Launch requested. No unique new window appeared. Nothing was typed.");
        if(r.op=="open") return new {ok=true,message=r.app+" is open.",target=t,stamp=initial};
        return FillBlank(r,h,t);
    }
    static object FillBlank(Request r,IntPtr h,Target t) {
        if(!Untitled(t))throw new ApplicationException("Only an empty untitled Notepad window can be filled.");
        if(String.IsNullOrWhiteSpace(r.text) || r.text.Length>3000) throw new InvalidOperationException();
        IntPtr edit=IntPtr.Zero;
        if(!Wait(()=>{
            var matches=new List<IntPtr>();
            EnumChildWindows(h,(child,data)=>{
                var name=new StringBuilder(80);
                GetClassName(child,name,name.Capacity);
                if(IsWindowVisible(child)&&(name.ToString()=="Edit"||name.ToString()=="RichEditD2DPT"))matches.Add(child);
                return true;
            },IntPtr.Zero);
            if(matches.Count!=1)return false;
            edit=matches[0];
            return true;
        },3000)) throw new ApplicationException("Notepad opened. No supported editor was found.");
        if(r.op=="fill") {
            CheckInput();
            SetForegroundWindow(h);
        }
        if(!Wait(()=>GetForegroundWindow()==h,1000)) throw new ApplicationException("Notepad did not come to the front. Nothing was typed.");
        var check=Inspect(h);
        int editorPid, windowPid;
        GetWindowThreadProcessId(edit,out editorPid);
        GetWindowThreadProcessId(h,out windowPid);
        if(check==null || check.id!=t.id || editorPid!=windowPid || check.title!=t.title ||
           !IsWindowVisible(edit) || GetForegroundWindow()!=h || Read(edit).Length!=0)
           throw new ApplicationException("Notepad changed or lost focus. Nothing was typed.");
        CheckInput();
        IntPtr result;
        if(SendMessageTimeout(edit,12,IntPtr.Zero,r.text.Replace("\r\n","\n").Replace("\n","\r\n"),2,1200,out result)==IntPtr.Zero ||
           Read(edit).Replace("\r\n","\n").Replace('\r','\n')!=r.text.Replace("\r\n","\n"))
           throw new ApplicationException("Notepad opened. Could not verify the text. Check the document.");
        return new {ok=true,message="Verified the text in Notepad.",target=Inspect(h)};
    }
    static string Read(IntPtr edit) {
        var text=new StringBuilder(6200);
        IntPtr result;
        if(SendMessageTimeout(edit,13,new IntPtr(text.Capacity),text,2,1000,out result)==IntPtr.Zero)
            throw new ApplicationException("Could not read back the editor.");
        return text.ToString();
    }
    static object Arrange(Request r) {
        long handle;
        if(String.IsNullOrEmpty(r.id) || !Int64.TryParse(r.id.Split('-')[0],out handle) || handle<=0)
            throw new ApplicationException("The window changed. Choose it again.");
        var h=new IntPtr(handle);
        Target t=Inspect(h);
        if(t==null || t.id!=r.id || t.title!=r.title) throw new ApplicationException("The window changed. Choose it again.");
        if(r.op=="inspect" || r.op=="control") return WindowContext(r,h,t);
        var area=Screen.FromHandle(h).WorkingArea;
        bool ok=false;
        CheckInput();
        switch(r.op) {
            case "fill": return FillBlank(r,h,t);
            case "maximize": case "minimize": case "restore": case "focus":
                if(r.op!="focus" || IsIconic(h)) ShowWindowAsync(h,r.op=="maximize"?3:r.op=="minimize"?6:9);
                if(r.op=="focus") SetForegroundWindow(h);
                ok=Wait(()=>r.op=="maximize"?IsZoomed(h):r.op=="minimize"?IsIconic(h):
                    r.op=="focus"?GetForegroundWindow()==h:!IsZoomed(h)&&!IsIconic(h),1500);
                break;
            case "left": case "right":
                if(IsZoomed(h)||IsIconic(h)) {
                    ShowWindowAsync(h,9);
                    if(!Wait(()=>!IsIconic(h)&&!IsZoomed(h),1200)) break;
                }
                var x=area.Left+(r.op=="left"?0:area.Width/2);
                t=Inspect(h);
                if(t==null||t.id!=r.id||t.title!=r.title) break;
                CheckInput();
                if(!SetWindowPos(h,IntPtr.Zero,x,area.Top,area.Width/2,area.Height,0x4014)) break;
                ok=Wait(()=>{Rect rect;return GetWindowRect(h,out rect)&&Math.Abs(rect.left-x)<16&&Math.Abs(rect.top-area.Top)<16&&Math.Abs(rect.right-rect.left-area.Width/2)<24;},1200);
                break;
            default: throw new InvalidOperationException();
        }
        t=Inspect(h);
        if(!ok||t==null||t.id!=r.id) throw new ApplicationException("Window state could not be verified. Check the app.");
        return new {ok=true,message="Window change verified.",target=t};
    }
    static void Emit(object value) {
        Console.WriteLine(Json.Serialize(value));
        Console.Out.Flush();
    }
    static object Listen(bool automatic) {
        using(var engine = new SpeechRecognitionEngine()) {
            var parts = new List<string>();
            var done = new ManualResetEvent(false);
            engine.LoadGrammar(new DictationGrammar());
            engine.SetInputToDefaultAudioDevice();
            if(automatic) {
                engine.InitialSilenceTimeout=TimeSpan.FromSeconds(8);
                engine.EndSilenceTimeout=TimeSpan.FromMilliseconds(950);
                engine.EndSilenceTimeoutAmbiguous=TimeSpan.FromMilliseconds(1450);
            }
            engine.SpeechRecognized += (s,e)=>{
                if(e.Result.Confidence>=0.45 && parts.Count<32) parts.Add(e.Result.Text);
                Emit(new {caption=String.Join(" ",parts)});
            };
            engine.SpeechHypothesized += (s,e)=>Emit(new {caption=String.Join(" ",parts)+" "+e.Result.Text});
            engine.RecognizeCompleted += (s,e)=>done.Set();
            engine.RecognizeAsync(automatic?RecognizeMode.Single:RecognizeMode.Multiple);
            Emit(new {listening=true});
            if(automatic) {
                if(!done.WaitOne(33000)) throw new ApplicationException("Microphone timed out. Try again.");
            } else {
                if(Console.ReadLine()!="finish") throw new InvalidOperationException();
                engine.RecognizeAsyncStop();
                if(!done.WaitOne(3000)) throw new ApplicationException("No final speech. Try again.");
            }
            return new {ok=true,text=String.Join(" ",parts)};
        }
    }
    static object ListenContinuously() {
        using(var done=new ManualResetEvent(false))
        using(var engine=new SpeechRecognitionEngine()) {
            engine.LoadGrammar(new DictationGrammar());
            var shortcuts=new GrammarBuilder {Culture=engine.RecognizerInfo.Culture};
            shortcuts.Append(new Choices("show files","show team","show activity","show memory",
                "open settings","cancel","never mind","stop listening"));
            engine.LoadGrammar(new Grammar(shortcuts));
            engine.SetInputToDefaultAudioDevice();
            engine.EndSilenceTimeout=TimeSpan.FromMilliseconds(950);
            engine.EndSilenceTimeoutAmbiguous=TimeSpan.FromMilliseconds(1450);
            engine.SpeechRecognized+=(s,e)=>{
                if(e.Result.Confidence>=0.45 && e.Result.Text.Length<=3000)
                    Emit(new {utterance=e.Result.Text});
                else Emit(new {unrecognized=true});
            };
            int heard=0;
            engine.AudioLevelUpdated+=(s,e)=>{
                if(e.AudioLevel>=5 && Interlocked.Exchange(ref heard,1)==0)
                    Emit(new {micSignal=true});
            };
            engine.SpeechRecognitionRejected+=(s,e)=>Emit(new {unrecognized=true});
            engine.SpeechHypothesized+=(s,e)=>Emit(new {caption=e.Result.Text});
            engine.RecognizeCompleted+=(s,e)=>done.Set();
            engine.RecognizeAsync(RecognizeMode.Multiple);
            Emit(new {listening=true});
            // EOF also ends capture if the Electron process exits unexpectedly.
            var input=new Thread(()=>{Console.ReadLine();done.Set();});
            input.IsBackground=true;
            input.Start();
            done.WaitOne();
            return new {ok=false,message="Microphone ended. Tap the orb to reconnect."};
        }
    }
    static object Transcribe(string pcm) {
        if(String.IsNullOrEmpty(pcm)||pcm.Length>700000) throw new InvalidOperationException();
        using(var audio=new MemoryStream(Convert.FromBase64String(pcm),false))
        using(var done=new ManualResetEvent(false))
        using(var engine=new SpeechRecognitionEngine()) {
            var results=new List<string>();
            var shortcuts=new GrammarBuilder {Culture=engine.RecognizerInfo.Culture};
            shortcuts.Append(new Choices("show files","show team","show activity","show memory",
                "open settings","cancel","never mind","stop","stop listening","allow","approve"));
            var commands=new Grammar(shortcuts);
            engine.LoadGrammar(commands);
            engine.LoadGrammar(new DictationGrammar());
            engine.SetInputToAudioStream(audio,new SpeechAudioFormatInfo(16000,AudioBitsPerSample.Sixteen,AudioChannel.Mono));
            engine.SpeechRecognized+=(s,e)=>{
                if(e.Result.Confidence>=(e.Result.Grammar==commands?0.40:0.30) && results.Count<24)
                    results.Add(e.Result.Text);
            };
            engine.RecognizeCompleted+=(s,e)=>done.Set();
            engine.RecognizeAsync(RecognizeMode.Multiple);
            if(!done.WaitOne(9500))throw new ApplicationException("Speech recognition timed out. Speak again.");
            return new {ok=true,text=String.Join(" ",results)};
        }
    }
    [STAThread]
    public static void Main() {
        Console.OutputEncoding=new UTF8Encoding(false);
        Console.InputEncoding=new UTF8Encoding(false);
        SetProcessDPIAware();
        try {
            var request=Json.Deserialize<Request>(Console.ReadLine());
            initial=LastInput();
            if(request.stamp.HasValue && request.stamp.Value!=initial)
                throw new ApplicationException("Manual input detected. Review again to continue.");
            if(request.op=="list") Emit(new {ok=true,windows=Windows().Values.ToArray()});
            else if(request.op=="listen") Emit(Listen(request.automatic));
            else if(request.op=="stream") Emit(ListenContinuously());
            else if(request.op=="transcribe") Emit(Transcribe(request.text));
            else if(request.op=="watch") Emit(WatchDesktop(request.id));
            else if(request.op=="searchResult") Emit(OpenSearchResult(request));
            else if(request.op=="ocr") Emit(new {ok=true,text=TaskReadImage(request.text)});
            else if(request.op=="front"||request.op=="desktop"||request.op=="observe"||request.op=="readWindow") Emit(DesktopContext(request.op,request.id));
            else if(request.op=="open"||request.op=="note") Emit(Launch(request));
            else Emit(Arrange(request));
        } catch(ApplicationException e) {
            Emit(new {ok=false,message=e.Message});
        } catch(Exception) {
            Emit(new {ok=false,message="Windows could not complete the request. Check the app or device."});
        }
    }
}
