using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Automation;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

internal static partial class WindowsLive {
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
    [DllImport("user32.dll")] static extern bool GetWindowDisplayAffinity(IntPtr h, out uint flags);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flag);
    [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int index);

    static void CheckControlInput(IntPtr h,IntPtr foreground) {
        if(LastInput()==initial)return;
        // A user can keep working in a different app. Yield on focus changes
        // or input over the approved window, including a child control.
        var active=GetForegroundWindow();
        var underCursor=GetAncestor(WindowFromPoint(System.Windows.Forms.Cursor.Position),2);
        if(active==h || active!=foreground || underCursor==h || active==IntPtr.Zero) CheckInput();
    }

    class ControlRecord {
        public string key, name, verb, state;
        [ScriptIgnore] public AutomationElement element;
    }
    static string Fingerprint(AutomationElement element, string name, string verb, string state) {
        var info=element.Current;
        var identity=Json.Serialize(new object[]{element.GetRuntimeId(), info.ProcessId,info.AutomationId,
            info.ControlType.Id, info.BoundingRectangle.ToString(), name, verb, state});
        using(var hash=SHA256.Create()) return Convert.ToBase64String(hash.ComputeHash(Encoding.UTF8.GetBytes(identity)));
    }
    static bool AllowedWindow(IntPtr h, Target original) {
        var now=Inspect(h);
        uint affinity;
        if(now==null || now.id!=original.id || now.title!=original.title || IsIconic(h) ||
           (GetWindowDisplayAffinity(h,out affinity) && affinity!=0)) return false;
        return !Regex.IsMatch(now.app,@"^(?:powershell|powershell_ise|pwsh|cmd|conhost|WindowsTerminal|regedit|Taskmgr|mmc|KeePass\w*|1Password|Bitwarden|CredentialUIBroker|SecurityHealth\w*|consent|LogonUI|LockApp|WindowsSecurity)$",RegexOptions.IgnoreCase)
            && !Regex.IsMatch(now.title,@"(?:Supergence Live|Windows Security|User Account Control|Windows PowerShell|Command Prompt|Password Manager)",RegexOptions.IgnoreCase);
    }
    static string Picture(IntPtr h, Rect r) {
        int w=r.right-r.left, height=r.bottom-r.top;
        if(w<24 || height<24 || (long)w*height>20000000) return null;
        using(var bitmap=new Bitmap(w,height,PixelFormat.Format24bppRgb)) {
            using(var g=Graphics.FromImage(bitmap)){
                var dc=g.GetHdc();
                try { if(!PrintWindow(h,dc,2))return null; }
                finally { g.ReleaseHdc(dc); }
            }
            var scale=Math.Min(1.0,1280.0/Math.Max(w,height));
            using(var preview=new Bitmap(bitmap,Math.Max(1,(int)(w*scale)),Math.Max(1,(int)(height*scale))))
            using(var data=new MemoryStream()) {
                preview.Save(data,ImageFormat.Jpeg);
                return data.Length>1000000?null:Convert.ToBase64String(data.ToArray());
            }
        }
    }
    static Target ActiveApp(IntPtr overlay, out IntPtr handle) {
        handle=GetForegroundWindow();
        if(handle==overlay) {
            var candidate=IntPtr.Zero;
            EnumWindows((window,data)=>{
                if(window==overlay || window==GetShellWindow() || IsIconic(window) ||
                   (GetWindowLong(window,-20)&0x80)!=0 || Inspect(window)==null) return true;
                candidate=window;
                return false;
            },IntPtr.Zero);
            handle=candidate;
        }
        var target=Inspect(handle);
        return target!=null && AllowedWindow(handle,target)?target:null;
    }
    static string DesktopPicture() {
        var area=System.Windows.Forms.SystemInformation.VirtualScreen;
        if(area.Width<24 || area.Height<24 || (long)area.Width*area.Height>40000000) return null;
        using(var full=new Bitmap(area.Width,area.Height,PixelFormat.Format24bppRgb)) {
            using(var graphics=Graphics.FromImage(full))
                graphics.CopyFromScreen(area.Location,Point.Empty,area.Size,CopyPixelOperation.SourceCopy);
            var scale=Math.Min(1.0,1280.0/Math.Max(area.Width,area.Height));
            using(var preview=new Bitmap(full,Math.Max(1,(int)(area.Width*scale)),Math.Max(1,(int)(area.Height*scale))))
            using(var data=new MemoryStream()) {
                preview.Save(data,ImageFormat.Jpeg);
                return data.Length>1000000?null:Convert.ToBase64String(data.ToArray());
            }
        }
    }
    static IntPtr OverlayHandle(string id) {
        long overlay;
        return Int64.TryParse(id,out overlay)?new IntPtr(overlay):IntPtr.Zero;
    }
    static object WatchDesktop(string overlayId) {
        var overlay=OverlayHandle(overlayId);
        var end=Task.Factory.StartNew<string>(Console.ReadLine);
        string previous=null, previousTarget=null;
        Emit(new {watching=true});
        while(!end.IsCompleted) {
            IntPtr handle, latestHandle;
            var target=ActiveApp(overlay,out handle);
            string jpeg=null;
            if(target!=null || handle==IntPtr.Zero || handle==GetShellWindow()) {
                try { jpeg=DesktopPicture(); }
                catch (System.ComponentModel.Win32Exception) { jpeg=null; }
                var latest=ActiveApp(overlay,out latestHandle);
                if(latestHandle!=handle || (latest==null?null:latest.id)!=(target==null?null:target.id)) jpeg=null;
            }
            var id=target==null?null:target.id;
            if(jpeg==null) Emit(new {frameUnavailable=true});
            else if(jpeg==previous && id==previousTarget) Emit(new {frameUnchanged=true});
            else Emit(new {frame=jpeg,targetId=id});
            previous=jpeg;
            previousTarget=id;
            end.Wait(700);
        }
        return new {ok=true};
    }
    static T AwaitResult<T>(Windows.Foundation.IAsyncOperation<T> operation) {
        var completion=new TaskCompletionSource<T>();
        operation.Completed=(asyncOp,status)=>{
            try { completion.SetResult(asyncOp.GetResults()); }
            catch(Exception error) { completion.SetException(error); }
        };
        return completion.Task.GetAwaiter().GetResult();
    }
    static string TaskReadImage(string jpeg) {
        return Task.Run(()=>ReadImage(jpeg)).GetAwaiter().GetResult();
    }
    static string ReadImage(string jpeg) {
        var engine=OcrEngine.TryCreateFromUserProfileLanguages();
        if(engine==null)throw new ApplicationException("Windows text recognition has no installed language.");
        using(var stream=new InMemoryRandomAccessStream()) {
            using(var writer=new DataWriter(stream)) {
                writer.WriteBytes(Convert.FromBase64String(jpeg));
                AwaitResult<uint>(writer.StoreAsync());
                writer.DetachStream();
            }
            stream.Seek(0);
            var decoder=AwaitResult(BitmapDecoder.CreateAsync(stream));
            using(var bitmap=AwaitResult(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Premultiplied))) {
                var result=AwaitResult(engine.RecognizeAsync(bitmap));
                var text=String.Join(Environment.NewLine,result.Lines.Select(line=>line.Text)).Trim();
                return text.Length>3000?text.Substring(0,3000):text;
            }
        }
    }
    static string AccessibleUrl(AutomationElement element) {
        return element.GetCurrentPropertyValue(ValuePattern.ValueProperty) as string;
    }
    static AutomationElement FindSearchDocument(IntPtr handle) {
        var type=new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Document);
        AutomationElement document=null;
        Wait(()=>{
            document=AutomationElement.FromHandle(handle).FindFirst(TreeScope.Descendants,type);
            return document!=null;
        },1500);
        return document;
    }
    static object OpenSearchResult(Request request) {
        IntPtr handle;
        var overlay=OverlayHandle(request.id);
        var target=ActiveApp(overlay,out handle);
        if(request.automatic) {
            // Wait for the requested search to replace the old tab. Never retry
            // the invocation itself, even if Chrome is slow to navigate.
            Wait(()=>{
                CheckInput();
                target=ActiveApp(overlay,out handle);
                return target!=null && target.app=="chrome" &&
                    target.title.StartsWith(request.text+" - Google Search",StringComparison.OrdinalIgnoreCase);
            },4500);
        }
        if(target==null || target.app!="chrome" || request.number<1 || request.number>5 || String.IsNullOrWhiteSpace(request.text))
            throw new ApplicationException("Bring the Chrome search results to the front.");
        var document=FindSearchDocument(handle);
        if(document==null)
            throw new ApplicationException("Chrome hasn’t exposed this page yet.");
        var source=AccessibleUrl(document);
        Uri page;
        if(document.Current.IsOffscreen || !Uri.TryCreate(source,UriKind.Absolute,out page) ||
           page.Scheme!="https" || page.Host!="www.google.com" || page.AbsolutePath!="/search" ||
           !page.Query.TrimStart('?').Split('&').Any(pair=>pair.StartsWith("q=") &&
              Uri.UnescapeDataString(pair.Substring(2).Replace("+"," "))==request.text))
            throw new ApplicationException("Return to the same Google results tab first.");
        var linkType=new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Hyperlink);
        var links=document.FindAll(TreeScope.Descendants,linkType);
        var heading=new PropertyCondition(AutomationElement.LocalizedControlTypeProperty,"heading");
        if(request.automatic && !links.Cast<AutomationElement>().Any(link=>link.FindFirst(TreeScope.Descendants,heading)!=null)) {
            Wait(()=>{
                CheckInput();
                links=document.FindAll(TreeScope.Descendants,linkType);
                return links.Cast<AutomationElement>().Any(link=>link.FindFirst(TreeScope.Descendants,heading)!=null);
            },2000);
        }
        int index=0;
        foreach(AutomationElement link in links) {
            if(link.FindFirst(TreeScope.Descendants,heading)==null) continue;
            Uri url;
            var address=AccessibleUrl(link);
            if(!Uri.TryCreate(address,UriKind.Absolute,out url) || url.Scheme!="https" ||
               url.Host==page.Host || url.Host.EndsWith(".googleadservices.com") || url.IsLoopback ||
               !String.IsNullOrEmpty(url.UserInfo)) continue;
            if(++index!=request.number) continue;
            IntPtr current;
            var active=ActiveApp(overlay,out current);
            if(active==null || current!=handle || active.id!=target.id || !AllowedWindow(handle,target) ||
               link.Current.IsOffscreen || !link.Current.IsEnabled || AccessibleUrl(document)!=source ||
               AccessibleUrl(link)!=address)
                throw new ApplicationException("That result isn’t visible or the page changed.");
            var invoke=link.GetCurrentPattern(InvokePattern.Pattern) as InvokePattern;
            CheckInput();
            invoke.Invoke();
            return new {ok=true,message="Activated the link to "+url.Host+"."};
        }
        throw new ApplicationException("I couldn’t identify that result in Chrome.");
    }
    static object DesktopContext(string op,string overlayId) {
        var overlayHandle=OverlayHandle(overlayId);
        IntPtr handle;
        var target=ActiveApp(overlayHandle,out handle);
        if(op=="front") return new {ok=true,target=target};
        if(target==null && handle!=IntPtr.Zero && handle!=GetShellWindow())
            throw new ApplicationException("Desktop view paused for this window. Switch to a regular app and try again.");
        if(op=="readWindow" && target==null)throw new ApplicationException("Open the window you want to read.");
        var frame=op=="desktop"?Task.Factory.StartNew<string>(DesktopPicture):null;
        var controls=new List<ControlRecord>();
        Rect rect;
        if(target!=null && GetWindowRect(handle,out rect)) {
            controls=Scan(handle,rect);
            if(op=="readWindow") {
                if(!AllowedWindow(handle,target))throw new ApplicationException("The window changed. Try again.");
                var image=Picture(handle,rect);
                if(image==null || !AllowedWindow(handle,target))throw new ApplicationException("No readable image.");
                var text=TaskReadImage(image);
                IntPtr current;
                var app=ActiveApp(overlayHandle,out current);
                if(app==null || app.id!=target.id || current!=handle)
                    throw new ApplicationException("The active app changed. Try again.");
                return new {ok=true,text=text};
            }
        }
        var jpeg=frame==null?null:frame.Result;
        IntPtr latestHandle;
        var latest=ActiveApp(overlayHandle,out latestHandle);
        if(latestHandle!=handle || (latest==null?null:latest.id)!=(target==null?null:target.id))
            throw new ApplicationException("The active app changed. Try again.");
        if(frame!=null && jpeg==null) throw new ApplicationException("Desktop image unavailable. Try again.");
        return new {ok=true,target=target,controls=controls,jpeg=jpeg};
    }
    static string Clean(string s) {
        var name=Regex.Replace(s??"", @"[\p{Cc}\p{Cf}]+"," ").Trim();
        return name.Length>140?name.Substring(0,140):name;
    }
    static bool Has(AutomationElement element, AutomationPattern pattern) {
        object value;
        return element.TryGetCurrentPattern(pattern,out value);
    }
    static ControlRecord Describe(AutomationElement element, Rect window, ref bool sensitive) {
        var p=element.Current;
        if(p.IsOffscreen)return null;
        if(p.IsPassword){sensitive=true;return null;}
        var b=p.BoundingRectangle;
        if(b.IsEmpty || b.Width<2 || b.Height<2 || b.Right<=window.left || b.Left>=window.right ||
            b.Top>=window.bottom || b.Bottom<=window.top)return null;
        string name=Clean(p.Name),verb="",state="";
        var type=p.ControlType;
        object pattern;
        if(name.Length==0 || p.Name.Length>140)return null;
        if(p.IsEnabled && !Regex.IsMatch(name,@"\b(password|passkey|security code|sign in|log in|approve|authorize|allow once|use microphone|run as administrator)\b",RegexOptions.IgnoreCase)){
            if(type==ControlType.CheckBox && element.TryGetCurrentPattern(TogglePattern.Pattern,out pattern)){
                state=((TogglePattern)pattern).Current.ToggleState.ToString();
                if(state=="On"||state=="Off")verb=state=="On"?"Uncheck":"Check";
            } else if((type==ControlType.TabItem||type==ControlType.RadioButton||type==ControlType.ListItem)
                && element.TryGetCurrentPattern(SelectionItemPattern.Pattern,out pattern)){
                if(((SelectionItemPattern)pattern).Current.IsSelected)state="Selected";
                else verb="Select";
            } else if((type==ControlType.Button||type==ControlType.MenuItem||type==ControlType.Hyperlink)
                && Has(element,InvokePattern.Pattern))verb="Press";
            else if(type==ControlType.Edit && element.TryGetCurrentPattern(ValuePattern.Pattern,out pattern)){
                var input=(ValuePattern)pattern;
                if(!input.Current.IsReadOnly && String.IsNullOrEmpty(input.Current.Value))verb="Fill";
            }
        }
        if(verb.Length==0 && type!=ControlType.Text && state.Length==0)return null;
        return new ControlRecord{element=element,name=name,state=state,verb=verb,
            key=verb.Length==0?null:Fingerprint(element,name,verb,state)};
    }
    static List<ControlRecord> Scan(IntPtr h, Rect rect) {
        var root=AutomationElement.FromHandle(h);
        var queue=new Queue<AutomationElement>();
        queue.Enqueue(root);
        var records=new List<ControlRecord>();
        var walker=TreeWalker.ControlViewWalker;
        int count=0;
        bool sensitive=false;
        while(queue.Count>0 && count<350 && records.Count<75) {
            var parent=queue.Dequeue();
            for(var e=walker.GetFirstChild(parent);e!=null && count<350 && records.Count<75;e=walker.GetNextSibling(e)) {
                count++;
                var entry=Describe(e,rect,ref sensitive);
                if(sensitive)throw new ApplicationException("A password field is visible. Choose another window.");
                if(entry!=null)records.Add(entry);
                if(!e.Current.IsOffscreen)queue.Enqueue(e);
            }
        }
        return records;
    }
    static object WindowContext(Request request, IntPtr h, Target t) {
        Rect rect;
        if(!AllowedWindow(h,t)|| !GetWindowRect(h,out rect))
            throw new ApplicationException("Choose a visible, unprotected app window.");
        var foreground=GetForegroundWindow();
        var records=Scan(h,rect);
        if(request.op=="inspect"){
            if(!AllowedWindow(h,t))throw new ApplicationException("The window changed. Choose it again.");
            string jpeg=Picture(h,rect);
            if(!AllowedWindow(h,t))throw new ApplicationException("The window changed. Choose it again.");
            if(jpeg==null && records.Count==0)throw new ApplicationException("No readable content in this window.");
            return new {ok=true, jpeg=jpeg, controls=records};
        }
        var matches=records.Where(c=>c.key!=null && c.key==request.key).ToList();
        if(matches.Count!=1 || !AllowedWindow(h,t))
            throw new ApplicationException("The control changed. Inspect this window again.");
        var item=matches[0];
        var element=item.element;
        bool sensitive=false;
        var latest=Describe(element,rect,ref sensitive);
        if(latest==null || latest.key!=item.key || sensitive || !AllowedWindow(h,t))
            throw new ApplicationException("The control changed. Inspect this window again.");
        CheckControlInput(h,foreground);
        bool verified=false;
        switch(item.verb) {
            case "Press":
                ((InvokePattern)element.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
                return new {ok=true,message="Pressed "+item.name+". Check the app for the result."};
            case "Check": case "Uncheck":
                var toggle=(TogglePattern)element.GetCurrentPattern(TogglePattern.Pattern);
                toggle.Toggle();
                verified=Wait(()=>toggle.Current.ToggleState.ToString()==(item.verb=="Check"?"On":"Off"),1200);
                break;
            case "Select":
                var select=(SelectionItemPattern)element.GetCurrentPattern(SelectionItemPattern.Pattern);
                select.Select();
                verified=Wait(()=>select.Current.IsSelected,1200);
                break;
            case "Fill":
                if(String.IsNullOrWhiteSpace(request.text)||request.text.Length>2000||request.text.Any(Char.IsControl))
                    throw new ApplicationException("Use one line of text for an empty field.");
                var input=(ValuePattern)element.GetCurrentPattern(ValuePattern.Pattern);
                if(input.Current.IsReadOnly || !String.IsNullOrEmpty(input.Current.Value))throw new ApplicationException("The field is no longer empty.");
                CheckControlInput(h,foreground);
                input.SetValue(request.text);
                verified=Wait(()=>input.Current.Value==request.text,1200);
                break;
            default: throw new InvalidOperationException();
        }
        return new {ok=verified,message=verified?"Verified the change to "+item.name+".":"Could not verify the change. Check the app."};
    }
}
