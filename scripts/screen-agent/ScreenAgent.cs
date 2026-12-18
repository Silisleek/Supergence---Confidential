using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Forms;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

internal static class ScreenAgent {
    public class Request {
        public string reqId { get; set; }
        public string op { get; set; }
        public string action { get; set; }
        public int x { get; set; }
        public int y { get; set; }
        public int toX { get; set; }
        public int toY { get; set; }
        public int delta { get; set; }
        public string text { get; set; }
        public string[] keys { get; set; }
        public bool enter { get; set; }
        public string windowTitle { get; set; }
        public string app { get; set; }
        public string target { get; set; }
        public string controlName { get; set; }
        public bool includeOcr { get; set; }
        public bool includeUia { get; set; }
        public bool includeImage { get; set; }
        public int maxControls { get; set; }
        public int maxOcr { get; set; }
        public int settleMs { get; set; }
        public int regionX { get; set; }
        public int regionY { get; set; }
        public int regionW { get; set; }
        public int regionH { get; set; }
        public int durationMs { get; set; }
        public string title { get; set; }
        public string position { get; set; }
    }

    public class WindowInfo {
        public string id, app, title;
        public int x, y, w, h;
        public bool isForeground, isMaximized, isMinimized;
    }

    public class ControlInfo {
        public int id;
        public string name, controlType, verb, state, value, automationId, windowApp;
        public int x, y, w, h, cx, cy;
    }

    public class OcrLineInfo {
        public string text;
        public int x, y, w, h, cx, cy;
    }

    delegate bool EnumWinProc(IntPtr h, IntPtr data);

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWinProc cb, IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT rect);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr order, int x, int y, int w, int height, int flags);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
    [DllImport("user32.dll")] static extern IntPtr FindWindow(string lpClassName, string lpWindowName);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
    [DllImport("user32.dll")] static extern IntPtr PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int index);

    const uint WM_CLOSE = 0x0010;
    const uint INPUT_MOUSE = 0;
    const uint INPUT_KEYBOARD = 1;
    const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    const uint MOUSEEVENTF_LEFTUP = 0x0004;
    const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    const uint MOUSEEVENTF_WHEEL = 0x0800;
    const uint KEYEVENTF_KEYUP = 0x0002;
    const uint KEYEVENTF_UNICODE = 0x0004;

    [StructLayout(LayoutKind.Sequential)]
    struct RECT { public int left, top, right, bottom; }

    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT {
        public int dx, dy;
        public uint mouseData, dwFlags, time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT {
        public ushort wVk, wScan;
        public uint dwFlags, time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Explicit)]
    struct INPUT_UNION {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct INPUT {
        public uint type;
        public INPUT_UNION u;
    }

    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 8000000 };
    static OcrEngine cachedOcrEngine;

    static OcrEngine GetOcrEngine() {
        if (cachedOcrEngine == null) {
            cachedOcrEngine = OcrEngine.TryCreateFromUserProfileLanguages();
        }
        return cachedOcrEngine;
    }

    static bool IsSensitiveApp(string procName, string title) {
        if (Regex.IsMatch(procName ?? "", @"^(?:CredentialUIBroker|SecurityHealth\w*|consent|LogonUI|LockApp|WindowsSecurity|KeePass\w*|1Password|Bitwarden)$", RegexOptions.IgnoreCase))
            return true;
        if (Regex.IsMatch(title ?? "", @"(?:Windows Security|User Account Control|Password Manager)", RegexOptions.IgnoreCase))
            return true;
        return false;
    }

    static List<WindowInfo> GetVisibleWindows(IntPtr foreground) {
        var list = new List<WindowInfo>();
        EnumWindows((h, data) => {
            if (!IsWindowVisible(h)) return true;
            var sb = new StringBuilder(256);
            if (GetWindowText(h, sb, sb.Capacity) == 0) return true;
            string title = sb.ToString().Trim();
            if (title.Length == 0) return true;
            int exStyle = GetWindowLong(h, -20);
            if ((exStyle & 0x80) != 0) return true; // Skip WS_EX_TOOLWINDOW
            RECT r;
            if (!GetWindowRect(h, out r)) return true;
            int w = r.right - r.left;
            int ht = r.bottom - r.top;
            if (w < 20 || ht < 20) return true;
            int pid;
            GetWindowThreadProcessId(h, out pid);
            string app = "unknown";
            try {
                using (var p = Process.GetProcessById(pid)) {
                    app = p.ProcessName;
                }
            } catch { }
            if (IsSensitiveApp(app, title)) return true;
            list.Add(new WindowInfo {
                id = h.ToInt64().ToString(),
                app = app,
                title = title.Length > 140 ? title.Substring(0, 140) : title,
                x = r.left,
                y = r.top,
                w = w,
                h = ht,
                isForeground = (h == foreground),
                isMaximized = IsZoomed(h),
                isMinimized = IsIconic(h)
            });
            return list.Count < 40;
        }, IntPtr.Zero);
        return list;
    }

    static string CleanText(string s, int maxLen) {
        if (string.IsNullOrEmpty(s)) return "";
        string c = Regex.Replace(s, @"[\p{Cc}\p{Cf}\r\n\t]+", " ").Trim();
        return c.Length > maxLen ? c.Substring(0, maxLen) : c;
    }

    static void ScanWindowUia(IntPtr h, string windowApp, List<ControlInfo> outList, int maxControls) {
        if (h == IntPtr.Zero || outList.Count >= maxControls) return;
        AutomationElement root;
        try {
            root = AutomationElement.FromHandle(h);
            if (root == null) return;
        } catch { return; }

        var queue = new Queue<AutomationElement>();
        queue.Enqueue(root);
        var walker = TreeWalker.ControlViewWalker;
        int visited = 0;

        while (queue.Count > 0 && visited < 450 && outList.Count < maxControls) {
            var parent = queue.Dequeue();
            AutomationElement child = null;
            try { child = walker.GetFirstChild(parent); } catch { child = null; }
            while (child != null && visited < 450 && outList.Count < maxControls) {
                visited++;
                try {
                    var p = child.Current;
                    if (!p.IsOffscreen && !p.IsPassword) {
                        var b = p.BoundingRectangle;
                        if (!b.IsEmpty && b.Width >= 4 && b.Height >= 4 && b.Width < 5000 && b.Height < 5000) {
                            string name = CleanText(p.Name, 100);
                            string autoId = CleanText(p.AutomationId, 60);
                            var ct = p.ControlType;
                            string typeName = ct != null ? ct.ProgrammaticName.Replace("ControlType.", "") : "Unknown";
                            string verb = "";
                            string state = p.IsEnabled ? "" : "disabled";
                            string val = "";

                            object pat;
                            if (p.IsEnabled) {
                                if (ct == ControlType.CheckBox && child.TryGetCurrentPattern(TogglePattern.Pattern, out pat)) {
                                    state = ((TogglePattern)pat).Current.ToggleState.ToString();
                                    verb = state == "On" ? "Uncheck" : "Check";
                                } else if ((ct == ControlType.TabItem || ct == ControlType.RadioButton || ct == ControlType.ListItem)
                                    && child.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pat)) {
                                    bool sel = ((SelectionItemPattern)pat).Current.IsSelected;
                                    state = sel ? "Selected" : "";
                                    if (!sel) verb = "Select";
                                } else if ((ct == ControlType.Button || ct == ControlType.MenuItem || ct == ControlType.Hyperlink || ct == ControlType.SplitButton)
                                    && child.TryGetCurrentPattern(InvokePattern.Pattern, out pat)) {
                                    verb = "Press";
                                } else if ((ct == ControlType.Edit || ct == ControlType.ComboBox)
                                    && child.TryGetCurrentPattern(ValuePattern.Pattern, out pat)) {
                                    var vp = (ValuePattern)pat;
                                    val = CleanText(vp.Current.Value, 80);
                                    if (!vp.Current.IsReadOnly) verb = "Fill";
                                }
                            }

                            if (!string.IsNullOrEmpty(verb) || !string.IsNullOrEmpty(name) || !string.IsNullOrEmpty(val)) {
                                if (ct != ControlType.Pane && ct != ControlType.Group && ct != ControlType.Window || !string.IsNullOrEmpty(verb)) {
                                    int rx = (int)Math.Round(b.Left);
                                    int ry = (int)Math.Round(b.Top);
                                    int rw = (int)Math.Round(b.Width);
                                    int rh = (int)Math.Round(b.Height);
                                    outList.Add(new ControlInfo {
                                        id = outList.Count + 1,
                                        name = name,
                                        controlType = typeName,
                                        verb = verb,
                                        state = state,
                                        value = val,
                                        automationId = autoId,
                                        windowApp = windowApp,
                                        x = rx,
                                        y = ry,
                                        w = rw,
                                        h = rh,
                                        cx = rx + rw / 2,
                                        cy = ry + rh / 2
                                    });
                                }
                            }
                        }
                        if (queue.Count < 200) queue.Enqueue(child);
                    }
                } catch { }
                try { child = walker.GetNextSibling(child); } catch { child = null; }
            }
        }
    }

    static T AwaitWinRt<T>(Windows.Foundation.IAsyncOperation<T> op) {
        var tcs = new TaskCompletionSource<T>();
        op.Completed = (asyncOp, status) => {
            try { tcs.SetResult(asyncOp.GetResults()); }
            catch (Exception ex) { tcs.SetException(ex); }
        };
        return tcs.Task.GetAwaiter().GetResult();
    }

    static List<OcrLineInfo> RunDesktopOcr(Bitmap bmp, int offsetX, int offsetY, int maxOcr) {
        var lines = new List<OcrLineInfo>();
        var engine = GetOcrEngine();
        if (engine == null) return lines;

        using (var ms = new MemoryStream()) {
            bmp.Save(ms, ImageFormat.Bmp);
            ms.Position = 0;
            using (var ras = new InMemoryRandomAccessStream()) {
                using (var writer = new DataWriter(ras)) {
                    writer.WriteBytes(ms.ToArray());
                    AwaitWinRt<uint>(writer.StoreAsync());
                    writer.DetachStream();
                }
                ras.Seek(0);
                var decoder = AwaitWinRt(BitmapDecoder.CreateAsync(ras));
                using (var sbmp = AwaitWinRt(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied))) {
                    var res = AwaitWinRt(engine.RecognizeAsync(sbmp));
                    foreach (var line in res.Lines) {
                        if (lines.Count >= maxOcr) break;
                        string text = CleanText(line.Text, 120);
                        if (string.IsNullOrEmpty(text)) continue;
                        double minX = double.MaxValue, minY = double.MaxValue, maxX = double.MinValue, maxY = double.MinValue;
                        foreach (var w in line.Words) {
                            var wr = w.BoundingRect;
                            if (wr.X < minX) minX = wr.X;
                            if (wr.Y < minY) minY = wr.Y;
                            if (wr.X + wr.Width > maxX) maxX = wr.X + wr.Width;
                            if (wr.Y + wr.Height > maxY) maxY = wr.Y + wr.Height;
                        }
                        if (minX == double.MaxValue) continue;
                        int rx = offsetX + (int)Math.Round(minX);
                        int ry = offsetY + (int)Math.Round(minY);
                        int rw = Math.Max(1, (int)Math.Round(maxX - minX));
                        int rh = Math.Max(1, (int)Math.Round(maxY - minY));
                        lines.Add(new OcrLineInfo {
                            text = text,
                            x = rx,
                            y = ry,
                            w = rw,
                            h = rh,
                            cx = rx + rw / 2,
                            cy = ry + rh / 2
                        });
                    }
                }
            }
        }
        return lines;
    }

    static object Perceive(Request r) {
        var sw = Stopwatch.StartNew();
        var vs = SystemInformation.VirtualScreen;
        var ps = Screen.PrimaryScreen.Bounds;
        var cur = Cursor.Position;
        var fg = GetForegroundWindow();
        var windows = GetVisibleWindows(fg);

        bool doUia = r.includeUia;
        bool doOcr = r.includeOcr;
        int maxControls = r.maxControls > 0 ? Math.Min(r.maxControls, 200) : 100;
        int maxOcr = r.maxOcr > 0 ? Math.Min(r.maxOcr, 300) : 140;

        var controls = new List<ControlInfo>();
        bool hasRegion = r.regionW > 0 && r.regionH > 0;
        int capX = hasRegion ? Math.Max(vs.X, r.regionX) : ps.X;
        int capY = hasRegion ? Math.Max(vs.Y, r.regionY) : ps.Y;
        int capW = hasRegion ? Math.Min(r.regionW, vs.Right - capX) : ps.Width;
        int capH = hasRegion ? Math.Min(r.regionH, vs.Bottom - capY) : ps.Height;
        if (capW < 4) capW = 4;
        if (capH < 4) capH = 4;

        if (doUia) {
            var fgWin = windows.FirstOrDefault(w => w.isForeground);
            if (fg != IntPtr.Zero && fgWin != null) {
                ScanWindowUia(fg, fgWin.app, controls, maxControls);
            }
            IntPtr tray = FindWindow("Shell_TrayWnd", null);
            if (tray != IntPtr.Zero && tray != fg && controls.Count < maxControls) {
                ScanWindowUia(tray, "taskbar", controls, maxControls);
            }
            if (hasRegion) {
                controls = controls.Where(c =>
                    c.x + c.w >= capX && c.x <= capX + capW &&
                    c.y + c.h >= capY && c.y <= capY + capH
                ).ToList();
            }
        }

        List<OcrLineInfo> ocrLines = new List<OcrLineInfo>();
        string imageBase64 = null;

        if (doOcr || r.includeImage) {
            using (var bmp = new Bitmap(capW, capH, PixelFormat.Format24bppRgb)) {
                using (var g = Graphics.FromImage(bmp)) {
                    g.CopyFromScreen(new Point(capX, capY), Point.Empty, new Size(capW, capH), CopyPixelOperation.SourceCopy);
                }
                if (doOcr) {
                    try {
                        ocrLines = Task.Run(() => RunDesktopOcr(bmp, capX, capY, maxOcr)).GetAwaiter().GetResult();
                    } catch { }
                }
                if (r.includeImage) {
                    double scale = Math.Min(1.0, 1280.0 / Math.Max(capW, capH));
                    using (var preview = new Bitmap(bmp, Math.Max(1, (int)(capW * scale)), Math.Max(1, (int)(capH * scale))))
                    using (var ms = new MemoryStream()) {
                        preview.Save(ms, ImageFormat.Jpeg);
                        imageBase64 = Convert.ToBase64String(ms.ToArray());
                    }
                }
            }
        }

        sw.Stop();
        return new {
            ok = true,
            reqId = r.reqId,
            elapsedMs = sw.ElapsedMilliseconds,
            region = hasRegion ? new { x = capX, y = capY, width = capW, height = capH } : null,
            screen = new {
                x = ps.X,
                y = ps.Y,
                width = ps.Width,
                height = ps.Height,
                virtualWidth = vs.Width,
                virtualHeight = vs.Height
            },
            cursor = new { x = cur.X, y = cur.Y },
            windows = windows,
            controls = controls,
            ocrLines = ocrLines,
            imageJpeg = imageBase64
        };
    }

    static void MouseClick(int x, int y, bool right, bool doubleClick) {
        SetCursorPos(x, y);
        Thread.Sleep(15);
        uint down = right ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_LEFTDOWN;
        uint up = right ? MOUSEEVENTF_RIGHTUP : MOUSEEVENTF_LEFTUP;
        var inputs = new INPUT[2];
        inputs[0].type = INPUT_MOUSE;
        inputs[0].u.mi.dwFlags = down;
        inputs[1].type = INPUT_MOUSE;
        inputs[1].u.mi.dwFlags = up;
        SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
        if (doubleClick) {
            Thread.Sleep(45);
            SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
        }
    }

    static void MouseDrag(int x1, int y1, int x2, int y2) {
        SetCursorPos(x1, y1);
        Thread.Sleep(20);
        var down = new INPUT[1];
        down[0].type = INPUT_MOUSE;
        down[0].u.mi.dwFlags = MOUSEEVENTF_LEFTDOWN;
        SendInput(1, down, Marshal.SizeOf(typeof(INPUT)));
        int steps = 10;
        for (int i = 1; i <= steps; i++) {
            int cx = x1 + (x2 - x1) * i / steps;
            int cy = y1 + (y2 - y1) * i / steps;
            SetCursorPos(cx, cy);
            Thread.Sleep(12);
        }
        var up = new INPUT[1];
        up[0].type = INPUT_MOUSE;
        up[0].u.mi.dwFlags = MOUSEEVENTF_LEFTUP;
        SendInput(1, up, Marshal.SizeOf(typeof(INPUT)));
    }

    static void MouseScroll(int x, int y, int delta) {
        if (x >= 0 && y >= 0) {
            SetCursorPos(x, y);
            Thread.Sleep(10);
        }
        var inp = new INPUT[1];
        inp[0].type = INPUT_MOUSE;
        inp[0].u.mi.dwFlags = MOUSEEVENTF_WHEEL;
        inp[0].u.mi.mouseData = unchecked((uint)(delta * 120));
        SendInput(1, inp, Marshal.SizeOf(typeof(INPUT)));
    }

    static void SendVirtualKey(ushort vk, bool up) {
        var inp = new INPUT[1];
        inp[0].type = INPUT_KEYBOARD;
        inp[0].u.ki.wVk = vk;
        inp[0].u.ki.dwFlags = up ? KEYEVENTF_KEYUP : 0;
        SendInput(1, inp, Marshal.SizeOf(typeof(INPUT)));
    }

    static void TypeUnicode(string text, bool pressEnter) {
        if (!string.IsNullOrEmpty(text)) {
            var inputs = new List<INPUT>();
            foreach (char ch in text) {
                if (ch == '\r') continue;
                if (ch == '\n') {
                    inputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new INPUT_UNION { ki = new KEYBDINPUT { wVk = 0x0D } } });
                    inputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new INPUT_UNION { ki = new KEYBDINPUT { wVk = 0x0D, dwFlags = KEYEVENTF_KEYUP } } });
                    continue;
                }
                if (ch == '\t') {
                    inputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new INPUT_UNION { ki = new KEYBDINPUT { wVk = 0x09 } } });
                    inputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new INPUT_UNION { ki = new KEYBDINPUT { wVk = 0x09, dwFlags = KEYEVENTF_KEYUP } } });
                    continue;
                }
                inputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new INPUT_UNION { ki = new KEYBDINPUT { wScan = ch, dwFlags = KEYEVENTF_UNICODE } } });
                inputs.Add(new INPUT { type = INPUT_KEYBOARD, u = new INPUT_UNION { ki = new KEYBDINPUT { wScan = ch, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP } } });
            }
            if (inputs.Count > 0) {
                SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
            }
        }
        if (pressEnter) {
            Thread.Sleep(15);
            SendVirtualKey(0x0D, false);
            SendVirtualKey(0x0D, true);
        }
    }

    static ushort ResolveVk(string key) {
        string k = (key ?? "").Trim().ToLowerInvariant();
        switch (k) {
            case "ctrl": case "control": return 0x11;
            case "alt": case "menu": return 0x12;
            case "shift": return 0x10;
            case "win": case "lwin": case "meta": case "cmd": return 0x5B;
            case "enter": case "return": return 0x0D;
            case "tab": return 0x09;
            case "esc": case "escape": return 0x1B;
            case "backspace": case "bs": return 0x08;
            case "delete": case "del": return 0x2E;
            case "space": return 0x20;
            case "up": return 0x26;
            case "down": return 0x28;
            case "left": return 0x25;
            case "right": return 0x27;
            case "home": return 0x24;
            case "end": return 0x23;
            case "pageup": case "pgup": return 0x21;
            case "pagedown": case "pgdn": return 0x22;
            case "f1": return 0x70; case "f2": return 0x71; case "f3": return 0x72; case "f4": return 0x73;
            case "f5": return 0x74; case "f6": return 0x75; case "f7": return 0x76; case "f8": return 0x77;
            case "f9": return 0x78; case "f10": return 0x79; case "f11": return 0x7A; case "f12": return 0x7B;
        }
        if (k.Length == 1) {
            char c = char.ToUpperInvariant(k[0]);
            if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) return (ushort)c;
        }
        return 0;
    }

    static void SendHotkey(string[] keys) {
        if (keys == null || keys.Length == 0) throw new ApplicationException("At least one key is required.");
        var vks = new List<ushort>();
        foreach (string k in keys) {
            ushort vk = ResolveVk(k);
            if (vk == 0) throw new ApplicationException("Unsupported key: " + k);
            vks.Add(vk);
        }
        for (int i = 0; i < vks.Count; i++) SendVirtualKey(vks[i], false);
        Thread.Sleep(25);
        for (int i = vks.Count - 1; i >= 0; i--) SendVirtualKey(vks[i], true);
    }

    static IntPtr FindTargetWindow(string titleOrApp) {
        if (string.IsNullOrWhiteSpace(titleOrApp)) return GetForegroundWindow();
        string q = titleOrApp.Trim().ToLowerInvariant();
        var wins = GetVisibleWindows(GetForegroundWindow());
        var match = wins.FirstOrDefault(w => w.title.ToLowerInvariant().Contains(q) || w.app.ToLowerInvariant() == q || w.app.ToLowerInvariant().Contains(q));
        if (match == null) return IntPtr.Zero;
        return new IntPtr(long.Parse(match.id));
    }

    static object Act(Request r) {
        string act = (r.action ?? "").Trim().ToLowerInvariant();
        switch (act) {
            case "click":
                MouseClick(r.x, r.y, false, false);
                return new { ok = true, reqId = r.reqId, message = "Clicked (" + r.x + ", " + r.y + ")" };
            case "double_click":
                MouseClick(r.x, r.y, false, true);
                return new { ok = true, reqId = r.reqId, message = "Double-clicked (" + r.x + ", " + r.y + ")" };
            case "right_click":
                MouseClick(r.x, r.y, true, false);
                return new { ok = true, reqId = r.reqId, message = "Right-clicked (" + r.x + ", " + r.y + ")" };
            case "move":
                SetCursorPos(r.x, r.y);
                return new { ok = true, reqId = r.reqId, message = "Moved cursor to (" + r.x + ", " + r.y + ")" };
            case "drag":
                MouseDrag(r.x, r.y, r.toX, r.toY);
                return new { ok = true, reqId = r.reqId, message = "Dragged (" + r.x + "," + r.y + ") -> (" + r.toX + "," + r.toY + ")" };
            case "scroll":
                MouseScroll(r.x, r.y, r.delta == 0 ? -3 : r.delta);
                return new { ok = true, reqId = r.reqId, message = "Scrolled delta " + (r.delta == 0 ? -3 : r.delta) };
            case "type":
                TypeUnicode(r.text ?? "", r.enter);
                return new { ok = true, reqId = r.reqId, message = "Typed " + (r.text ?? "").Length + " chars" + (r.enter ? " + Enter" : "") };
            case "hotkey":
                SendHotkey(r.keys);
                return new { ok = true, reqId = r.reqId, message = "Sent hotkey " + string.Join("+", r.keys) };
            case "focus_window": {
                IntPtr h = FindTargetWindow(r.windowTitle ?? r.app ?? r.target);
                if (h == IntPtr.Zero) return new { ok = false, reqId = r.reqId, message = "Matching visible window not found." };
                if (IsIconic(h)) ShowWindowAsync(h, 9);
                SetForegroundWindow(h);
                return new { ok = true, reqId = r.reqId, message = "Focused window." };
            }
            case "window_action": {
                IntPtr h = FindTargetWindow(r.windowTitle ?? r.app ?? r.target);
                if (h == IntPtr.Zero) return new { ok = false, reqId = r.reqId, message = "Matching visible window not found." };
                string sub = (r.text ?? "").Trim().ToLowerInvariant();
                if (sub == "maximize") ShowWindowAsync(h, 3);
                else if (sub == "minimize") ShowWindowAsync(h, 6);
                else if (sub == "restore") ShowWindowAsync(h, 9);
                else if (sub == "close") PostMessage(h, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                else if (sub == "left" || sub == "right") {
                    if (IsZoomed(h) || IsIconic(h)) { ShowWindowAsync(h, 9); Thread.Sleep(120); }
                    var area = Screen.FromHandle(h).WorkingArea;
                    int wx = area.Left + (sub == "left" ? 0 : area.Width / 2);
                    SetWindowPos(h, IntPtr.Zero, wx, area.Top, area.Width / 2, area.Height, 0x0014);
                } else {
                    return new { ok = false, reqId = r.reqId, message = "Unknown window_action: " + sub };
                }
                return new { ok = true, reqId = r.reqId, message = "Window action '" + sub + "' executed." };
            }
            case "launch_app": {
                string t = (r.target ?? r.app ?? r.text ?? "").Trim();
                if (string.IsNullOrEmpty(t)) return new { ok = false, reqId = r.reqId, message = "Target application or URL is required." };
                Process.Start(new ProcessStartInfo(t) { UseShellExecute = true });
                return new { ok = true, reqId = r.reqId, message = "Launched: " + t };
            }
            default:
                return new { ok = false, reqId = r.reqId, message = "Unknown action: " + act };
        }
    }

    static readonly object overlayLock = new object();
    static Form activeOverlayForm;

    class HudOverlayForm : Form {
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams {
            get {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= 0x00000080 | 0x00000008 | 0x00080000 | 0x00000020 | 0x08000000;
                return cp;
            }
        }
    }

    static object WriteOverlay(Request r) {
        string bodyText = (r.text ?? "").Trim();
        if (string.IsNullOrEmpty(bodyText)) return new { ok = false, reqId = r.reqId, message = "Overlay text is required." };
        if (bodyText.Length > 600) bodyText = bodyText.Substring(0, 600);
        string titleText = string.IsNullOrWhiteSpace(r.title) ? "Supergence" : r.title.Trim();
        int duration = r.durationMs > 0 ? Math.Min(30000, Math.Max(1000, r.durationMs)) : 5000;
        string pos = (r.position ?? "top-right").Trim().ToLowerInvariant();

        lock (overlayLock) {
            if (activeOverlayForm != null && !activeOverlayForm.IsDisposed) {
                try { activeOverlayForm.BeginInvoke(new Action(() => activeOverlayForm.Close())); } catch { }
            }
        }

        var thread = new Thread(() => {
            var form = new HudOverlayForm();
            form.FormBorderStyle = FormBorderStyle.None;
            form.StartPosition = FormStartPosition.Manual;
            form.TopMost = true;
            form.ShowInTaskbar = false;
            form.BackColor = Color.FromArgb(12, 14, 18);
            form.Padding = new Padding(16, 12, 16, 12);

            var accent = new Panel {
                BackColor = Color.FromArgb(217, 119, 87),
                Dock = DockStyle.Left,
                Width = 4
            };
            var titleLbl = new Label {
                Text = titleText,
                ForeColor = Color.FromArgb(217, 119, 87),
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                AutoSize = true,
                MaximumSize = new Size(380, 0),
                Location = new Point(16, 10)
            };
            var msgLbl = new Label {
                Text = bodyText,
                ForeColor = Color.FromArgb(244, 244, 245),
                Font = new Font("Segoe UI", 10.5f, FontStyle.Regular),
                AutoSize = true,
                MaximumSize = new Size(380, 0),
                Location = new Point(16, 32)
            };

            form.Controls.Add(msgLbl);
            form.Controls.Add(titleLbl);
            form.Controls.Add(accent);

            int width = Math.Min(420, Math.Max(220, Math.Max(titleLbl.PreferredWidth, msgLbl.PreferredWidth) + 36));
            int height = Math.Min(320, Math.Max(68, msgLbl.PreferredHeight + 48));
            form.Size = new Size(width, height);

            var wa = Screen.PrimaryScreen.WorkingArea;
            int fx = wa.Right - width - 20;
            int fy = wa.Top + 20;
            if (pos == "top-center") { fx = wa.Left + (wa.Width - width) / 2; fy = wa.Top + 20; }
            else if (pos == "bottom-right") { fx = wa.Right - width - 20; fy = wa.Bottom - height - 20; }
            else if (pos == "top-left") { fx = wa.Left + 20; fy = wa.Top + 20; }
            form.Location = new Point(fx, fy);

            form.Paint += (s, e) => {
                using (var pen = new Pen(Color.FromArgb(46, 52, 64), 1)) {
                    e.Graphics.DrawRectangle(pen, 0, 0, form.Width - 1, form.Height - 1);
                }
            };

            var timer = new System.Windows.Forms.Timer { Interval = duration };
            timer.Tick += (s, e) => {
                timer.Stop();
                timer.Dispose();
                form.Close();
            };

            lock (overlayLock) { activeOverlayForm = form; }
            timer.Start();
            Application.Run(form);
            lock (overlayLock) { if (activeOverlayForm == form) activeOverlayForm = null; }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.IsBackground = true;
        thread.Start();

        return new { ok = true, reqId = r.reqId, message = "Displayed on-screen message for " + duration + "ms.", durationMs = duration };
    }

    static object HandleRequest(Request r) {
        if (r == null) return new { ok = false, message = "Empty request" };
        if (r.op == "ping") return new { ok = true, reqId = r.reqId, pong = true };
        if (r.op == "perceive") return Perceive(r);
        if (r.op == "write_overlay") return WriteOverlay(r);
        if (r.op == "clear_overlay") {
            lock (overlayLock) {
                if (activeOverlayForm != null && !activeOverlayForm.IsDisposed) {
                    try { activeOverlayForm.BeginInvoke(new Action(() => activeOverlayForm.Close())); } catch { }
                }
            }
            return new { ok = true, reqId = r.reqId, message = "Cleared on-screen message." };
        }
        if (r.op == "act") {
            var res = Act(r);
            if (r.settleMs > 0) Thread.Sleep(Math.Min(r.settleMs, 2000));
            return res;
        }
        return new { ok = false, reqId = r.reqId, message = "Unknown op: " + r.op };
    }

    static void Emit(object val) {
        Console.WriteLine(Json.Serialize(val));
        Console.Out.Flush();
    }

    [STAThread]
    public static void Main(string[] args) {
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.InputEncoding = new UTF8Encoding(false);
        SetProcessDPIAware();

        bool once = args != null && args.Length > 0 && args[0] == "--once";
        string line;
        while ((line = Console.ReadLine()) != null) {
            if (string.IsNullOrWhiteSpace(line)) {
                if (once) break;
                continue;
            }
            Request r = null;
            try {
                r = Json.Deserialize<Request>(line);
                Emit(HandleRequest(r));
            } catch (ApplicationException e) {
                Emit(new { ok = false, reqId = r != null ? r.reqId : null, message = e.Message });
            } catch (Exception e) {
                Emit(new { ok = false, reqId = r != null ? r.reqId : null, message = "ScreenAgent error: " + e.Message });
            }
            if (once) break;
        }
    }
}
