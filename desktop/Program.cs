// 夜行事務所（Nocturne）桌面程式：獨立視窗＋工作列圖示，並在背景執行 server.js
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("夜行事務所")]
[assembly: AssemblyProduct("夜行事務所")]

static class Program {
  public const string Title = "夜行事務所";
  public static readonly string Root = AppDomain.CurrentDomain.BaseDirectory, Lib = Path.Combine(Root, "desktop", "lib");
  public static readonly string Port = Environment.GetEnvironmentVariable("OFFICE_WEB_PORT") ?? "4870";
  public static readonly string Data = Environment.GetEnvironmentVariable("OFFICE_DATA") ?? Path.Combine(Root, "data");
  public static readonly string Log = Path.Combine(Data, "office.log");
  public static EventWaitHandle ShowSignal, QuitSignal;

  [STAThread]
  static void Main(string[] args) {
    AppDomain.CurrentDomain.AssemblyResolve += delegate(object s, ResolveEventArgs e) { string f = Path.Combine(Lib, new AssemblyName(e.Name).Name + ".dll"); return File.Exists(f) ? Assembly.LoadFrom(f) : null; };
    ShowSignal = new EventWaitHandle(false, EventResetMode.AutoReset, "AiOffice.Show." + Port);
    QuitSignal = new EventWaitHandle(false, EventResetMode.AutoReset, "AiOffice.Quit." + Port);
    bool first, quit = Array.IndexOf(args, "--quit") >= 0;
    using (new Mutex(true, "AiOffice.Run." + Port, out first)) {
      if (!first) { (quit ? QuitSignal : ShowSignal).Set(); return; } // 已經開著：叫出原本的視窗
      if (quit) return;
      Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
      Run();
    }
  }
  static void Run() { CoreWebView2Environment.SetLoaderDllFolderPath(Lib); Application.Run(new Office()); }
}

class Office : Form {
  readonly WebView2 web = new WebView2();
  readonly Label wait = new Label();
  readonly NotifyIcon tray = new NotifyIcon();
  readonly System.Windows.Forms.Timer watch = new System.Windows.Forms.Timer();
  Process server; bool leaving, hinted;
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int what, ref int value, int size);
  static void Tint(IntPtr h, int what, int value) { DwmSetWindowAttribute(h, what, ref value, 4); } // Windows 11 才有這些顏色，舊版會維持原樣

  [StructLayout(LayoutKind.Sequential)] struct Box { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool ReleaseCapture();
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int how);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Box b);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  const int CAPTION = 2; // 告訴 Windows「按在標題列上」，拖曳、貼邊、從放大拖下來都由 Windows 處理
  int Edge { get { return Math.Max(4, DeviceDpi * 4 / 96); } }
  bool wasPlain = true; DateTime lastDown; Point lastAt; string told = "";

  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e); int sky = 0x33221B; Tint(Handle, 20, 1); Tint(Handle, 34, sky); Tint(Handle, 35, sky); // 顏色順序是藍綠紅
    SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x37); // 重算外框，拿掉內建標題列
  }
  // 標題列由畫面自己畫（public/top.js），外框、陰影、貼邊和調整大小仍用 Windows 的
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x83 && m.WParam != IntPtr.Zero) { // 內容區往上延伸，蓋掉標題列
      int top = ((Box)Marshal.PtrToStructure(m.LParam, typeof(Box))).T; base.WndProc(ref m);
      Box b = (Box)Marshal.PtrToStructure(m.LParam, typeof(Box)); b.T = top + (IsZoomed(Handle) ? GetSystemMetrics(33) + GetSystemMetrics(92) : 0); Marshal.StructureToPtr(b, m.LParam, false); return;
    }
    if (m.Msg == 0x47) { // 從放大或最小化回來時，WinForms 會把標題列高度再加一次，視窗越開越高；改回 Windows 給的大小
      bool plain = !IsZoomed(Handle) && !IsIconic(Handle), back = plain && !wasPlain; wasPlain = plain; Box want, got; GetWindowRect(Handle, out want); base.WndProc(ref m);
      if (back) { GetWindowRect(Handle, out got); if (!got.Equals(want)) SetWindowPos(Handle, IntPtr.Zero, want.L, want.T, want.R - want.L, want.B - want.T, 0x14); }
      return;
    }
    base.WndProc(ref m);
    if (m.Msg == 0x84 && m.Result == (IntPtr)1 && WindowState == FormWindowState.Normal) { // 上緣留一小條可以拉大小
      Point p = PointToClient(new Point(unchecked((int)m.LParam.ToInt64()))); if (p.Y < Edge) m.Result = (IntPtr)(p.X < Edge * 3 ? 13 : p.X >= ClientSize.Width - Edge * 3 ? 14 : 12);
    }
  }
  protected override void OnSizeChanged(EventArgs e) { base.OnSizeChanged(e); Padding = new Padding(0, WindowState == FormWindowState.Normal ? Edge : 0, 0, 0); Tell(false); }
  void Tell(bool force) { string now = WindowState == FormWindowState.Maximized ? "max" : "normal"; if (web.CoreWebView2 == null || (!force && now == told)) return; told = now; web.CoreWebView2.PostWebMessageAsString(now); }
  void Grab() { // 按住拖動；很快按兩下就放大或還原
    Point at = Cursor.Position; bool twice = (DateTime.UtcNow - lastDown).TotalMilliseconds < SystemInformation.DoubleClickTime && Math.Abs(at.X - lastAt.X) < 6 && Math.Abs(at.Y - lastAt.Y) < 6; lastDown = twice ? DateTime.MinValue : DateTime.UtcNow; lastAt = at;
    if (twice) { Flip(); return; }
    if ((MouseButtons & MouseButtons.Left) == 0) return; // 已經放開了
    ReleaseCapture(); PostMessage(Handle, 0xA1, (IntPtr)CAPTION, (IntPtr)((at.Y << 16) | (at.X & 0xFFFF)));
  }
  void Flip() { WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; }
  string goal = "decide"; // 點通知後要翻到哪一頁
  void Hear(string what) {
    if (what.StartsWith("news:")) { // 老闆正看著這個視窗就不用跳
      string[] n = what.Split(new[] { ':' }, 3); if (n.Length < 3 || Form.ActiveForm == this) return; goal = n[1]; tray.ShowBalloonTip(8000, Program.Title, n[2].Length > 200 ? n[2].Substring(0, 200) : n[2], ToolTipIcon.None); return;
    }
    if (what == "drag") Grab(); else if (what == "max") Flip(); else if (what == "min") WindowState = FormWindowState.Minimized; else if (what == "close") Close(); else if (what == "state") Tell(true);
    else if (what == "menu") PostMessage(Handle, 0x313, IntPtr.Zero, (IntPtr)((Cursor.Position.Y << 16) | (Cursor.Position.X & 0xFFFF)));
  }

  public Office() {
    Text = Program.Title; Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); BackColor = Color.FromArgb(27, 34, 51);
    Rectangle a = Screen.PrimaryScreen.WorkingArea; Size = new Size(a.Width * 9 / 10, a.Height * 9 / 10); float zoom; using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) zoom = g.DpiX / 96; MinimumSize = new Size(Math.Min(a.Width / 2, (int)(450 * zoom)), Math.Min(a.Height / 2, (int)(330 * zoom))); StartPosition = FormStartPosition.CenterScreen;
    wait.Dock = DockStyle.Fill; wait.TextAlign = ContentAlignment.MiddleCenter; wait.ForeColor = Color.White; wait.Font = new Font("Microsoft JhengHei UI", 14); wait.Text = "開門中…";
    web.Dock = DockStyle.Fill; web.Visible = false; wait.MouseDown += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) Grab(); }; Controls.Add(web); Controls.Add(wait);
    ContextMenuStrip menu = new ContextMenuStrip();
    menu.Items.Add("打開辦公室", null, delegate { Reveal(); });
    menu.Items.Add("查看紀錄", null, delegate { if (File.Exists(Program.Log)) Process.Start("notepad.exe", "\"" + Program.Log + "\""); });
    menu.Items.Add("-");
    menu.Items.Add("結束，讓員工下班", null, delegate { if (MessageBox.Show("進行中的工作會先停下來，下次開門可以按「繼續」接著做。要結束嗎？", Program.Title, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes) Quit(); });
    tray.Icon = Icon; tray.Text = Program.Title; tray.ContextMenuStrip = menu; tray.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) Reveal(); };
    tray.BalloonTipClicked += delegate { Reveal(); if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsString("go:" + goal); };
    watch.Interval = 300; watch.Tick += delegate { if (Program.QuitSignal.WaitOne(0)) Quit(); else if (Program.ShowSignal.WaitOne(0)) Reveal(); else if (server != null && server.HasExited) Fail("辦公室意外停止了，原因請看：\n" + Program.Log); };
    Load += async delegate { try { await Open(); } catch (Exception e) { Fail("辦公室沒有開成功：\n" + e.Message); } };
    FormClosing += delegate(object s, FormClosingEventArgs e) {
      if (leaving) return;
      if (e.CloseReason != CloseReason.UserClosing) { Stop(); return; } // 關機或登出
      e.Cancel = true; web.Visible = false; Hide(); // 按 X 只是收起來，員工繼續工作。畫面也要一起收，不然網頁不知道沒人在看，會一直畫、一直寫閒聊
      if (!hinted) { hinted = true; goal = "chat"; tray.ShowBalloonTip(4000, Program.Title, "員工還在工作。點工作列右下角的圖示可以回來，右鍵可以結束。", ToolTipIcon.None); }
    };
  }

  async Task Open() {
    ProcessStartInfo i = new ProcessStartInfo("node.exe", "server.js --tray"); i.WorkingDirectory = Program.Root; i.UseShellExecute = false; i.CreateNoWindow = true; i.RedirectStandardInput = true; i.RedirectStandardOutput = true;
    try { server = Process.Start(i); } catch (System.ComponentModel.Win32Exception) { Fail("找不到 Node.js，請先安裝。"); return; }
    Task<string> ready = server.StandardOutput.ReadLineAsync(); // server.js 開好門會回一行 ready
    if (await Task.WhenAny(ready, Task.Delay(20000)) != ready) { Fail("等太久了，辦公室沒有回應。原因請看：\n" + Program.Log); return; }
    if (ready.Result != "ready") { server.WaitForExit(3000); Fail(server.HasExited && server.ExitCode == 3 ? "連接埠 " + Program.Port + " 已經被另一個程式（或另一個辦公室）使用，請先關掉它。" : "辦公室沒有開成功，原因請看：\n" + Program.Log); return; }
    tray.Visible = true; watch.Start();
    string home = "http://localhost:" + Program.Port + "/";
    await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Data, "window")));
    CoreWebView2Settings o = web.CoreWebView2.Settings; o.AreDevToolsEnabled = false; o.IsStatusBarEnabled = false; o.IsZoomControlEnabled = false; o.AreBrowserAcceleratorKeysEnabled = false; o.IsPasswordAutosaveEnabled = false; o.IsGeneralAutofillEnabled = false;
    web.CoreWebView2.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) { if (!e.Uri.StartsWith(home)) e.Cancel = true; }; // 這個視窗只顯示辦公室
    web.CoreWebView2.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
    web.CoreWebView2.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs e) { if (!e.Source.StartsWith(home)) return; string what = e.TryGetWebMessageAsString(); BeginInvoke((Action)delegate { Hear(what); }); };
    web.CoreWebView2.ProcessFailed += delegate(object s, CoreWebView2ProcessFailedEventArgs e) { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) web.Reload(); else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) Fail("畫面意外關閉了，請重新打開。"); };
    web.CoreWebView2.DocumentTitleChanged += delegate { string now = web.CoreWebView2.DocumentTitle; tray.Text = now.StartsWith("(") ? Program.Title + "：" + now.Substring(1, now.IndexOf(')') - 1) + " 件等你決定" : Program.Title; }; // 滑到圖示上就知道有沒有事
    web.CoreWebView2.NavigationCompleted += delegate { wait.Visible = false; web.Visible = Visible; if (Visible) web.Focus(); };
    web.CoreWebView2.Navigate(home);
  }

  void Reveal() { Show(); if (!wait.Visible) web.Visible = true; if (WindowState == FormWindowState.Minimized) ShowWindow(Handle, 9); Activate(); }
  void Stop() { watch.Stop(); if (server == null || server.HasExited) return; try { server.StandardInput.Close(); server.WaitForExit(5000); } catch (IOException) { } } // server.js 看到輸入關閉就會存檔、停下員工
  void Quit() { leaving = true; tray.Visible = false; Stop(); Application.Exit(); }
  void Fail(string text) { if (leaving) return; watch.Stop(); leaving = true; MessageBox.Show(text, Program.Title, MessageBoxButtons.OK, MessageBoxIcon.Warning); Quit(); }
}
