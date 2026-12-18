using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("Cherry Studio 增强版")]
[assembly: System.Reflection.AssemblyDescription("CherryPlus 本地增强启动器 V3.5.4")]
[assembly: System.Reflection.AssemblyVersion("3.5.4.0")]
[assembly: System.Reflection.AssemblyFileVersion("3.5.4.0")]

// Compile as a Windows GUI application with .NET Framework 4.8, /target:winexe.
// The GUI and its non-interactive status check share a single launch decision.
internal static class Program
{
    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    [STAThread]
    private static int Main(string[] args)
    {
        bool check = args.Length == 1 && (args[0] == "--check" || args[0] == "/check");
        if (args.Length > 0 && !check && !(args.Length == 1 && args[0] == "--manage")) return 64;
        if (!check) SetProcessDPIAware();
        bool manage = !check && (args.Length == 1 || (Control.ModifierKeys & Keys.Shift) != 0);
        string home = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (String.IsNullOrEmpty(home)) return 20;
        string exe = Locate(home), root = Path.Combine(home, "CherryRetry");
        LauncherInstall setup = null;
        if (!check && !manage && !LauncherInstall.IsInstalled(Application.ExecutablePath, root))
            setup = new LauncherInstall(Application.ExecutablePath, root,
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory));
        var session = new PlusSession(exe, root, IsCherryRunning,
            delegate {
                var info = new ProcessStartInfo(exe) {
                    WorkingDirectory = Path.GetDirectoryName(exe), UseShellExecute = false
                };
                using (var process = Process.Start(info))
                    if (process == null) throw new Win32Exception();
            }, setup);
        // /check reports 0=current, 10=stock candidate, 11=prior enhancement,
        // 12=remembered direct launch, 20=missing, 21=check failed, 22=busy.
        using (var gate = new Mutex(false, @"Local\CherryRetry.Plus.SingleLaunch.18422"))
        {
            bool taken;
            try { taken = gate.WaitOne(0); }
            catch (AbandonedMutexException) { taken = true; }
            if (!taken) return check ? 22 : 0;
            try {
                if (check) { session.Run(PlusAction.Inspect); return session.CheckCode; }
                if (session.Run(manage || setup != null ? PlusAction.Inspect : PlusAction.Start)) return 0;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (var panel = new PlusPanel(session)) Application.Run(panel);
                return session.Started ? 0 : 1;
            }
            finally { gate.ReleaseMutex(); }
        }
    }

    internal static string Locate(string home)
    {
        string[] roots = {
            Path.Combine(home, "Programs"),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86)
        };
        foreach (var root in roots) {
            if (String.IsNullOrEmpty(root)) continue;
            string exe = Path.Combine(root, "Cherry Studio", "Cherry Studio.exe");
            if (File.Exists(exe)) return exe;
        }
        return Path.Combine(roots[0], "Cherry Studio", "Cherry Studio.exe");
    }

    private static bool IsCherryRunning()
    {
        // Be conservative while an updater or another session holds the application open.
        Process[] running = Process.GetProcessesByName("Cherry Studio");
        try { return running.Length != 0; }
        finally { foreach (Process p in running) p.Dispose(); }
    }
}

internal enum PlusAction { Inspect, Start, Direct, Retry, Restore, Install }

internal sealed class PlusSession
{
    private readonly string exe, archive, originals, state;
    private readonly Func<bool> running;
    private readonly Action start;
    private LauncherInstall setup;
    private string hash = "", kind = "unknown", version = "未识别", fault = "";
    private bool direct, busy;
    internal bool Started { get; private set; }
    internal string Title { get; private set; }
    internal string Detail { get; private set; }
    internal bool Problem { get { return fault.Length != 0; } }
    internal bool CanOpen { get { return File.Exists(exe) && File.Exists(archive); } }
    internal bool IsSetup { get { return setup != null; } }
    internal bool CanInstall { get { return IsSetup && !busy && !Problem && kind != "unknown"; } }
    internal bool CanRestore { get { return kind == "current" || kind == "old"; } }
    internal bool CanRemember { get { return !IsSetup && !direct && (fault == "compatibility" || fault == "access") && hash.Length == 64 && !busy && !CanRestore; } }
    internal string Mode { get { return direct ? "直接启动" : kind == "current" ? "增强版 V3.5.4" : kind == "old" ? "旧版增强" : kind == "stock" ? "官方原版" : "待检查"; } }
    internal string Summary { get { return "Cherry Studio  " + version + "     ·     " + Mode + (busy ? "     ·     正在运行" : ""); } }
    internal string Report {
        get {
            return "Cherry Studio 增强版  |  Windows " + (Environment.Is64BitOperatingSystem ? "64" : "32") + " 位\r\n" + Summary +
                 "\r\n程序指纹  " + (hash.Length >= 16 ? hash.Substring(0,16) : "未知") +
                 "\r\n检查结果  " + (Problem ? fault : kind) + "\r\n" + Title + "\r\n" + Detail;
        }
    }
    internal int CheckCode { get { return !CanOpen ? 20 : Problem ? 21 : direct ? 12 : kind == "current" ? 0 : kind == "old" ? 11 : 10; } }

    internal PlusSession(string app, string root, Func<bool> isRunning, Action open, LauncherInstall installer = null)
    {
        setup = installer;
        exe = app;
        archive = Path.Combine(Path.GetDirectoryName(exe), "resources", "app.asar");
        state = Path.Combine(root,"state");
        originals = Path.Combine(root,"originals");
        running = isRunning;
        start = open;
    }

    private string Marker(string digest)
    {
        if (digest == null || !Regex.IsMatch(digest, @"\A[0-9a-fA-F]{64}\z")) throw new InvalidDataException();
        return Path.Combine(state, "direct-" + digest.ToLowerInvariant() + ".flag");
    }

    private bool Remember(string digest)
    {
        string file = Marker(digest);
        Guard();
        bool created = !HasMarker(file);
        if (created) {
            Directory.CreateDirectory(state);
            using (File.Open(file, FileMode.CreateNew, FileAccess.Write, FileShare.None)) { }
        }
        direct = true;
        return created;
    }

    private bool HasMarker(string file)
    {
        PatchEngine.CheckPath(Path.GetDirectoryName(state), true);
        PatchEngine.CheckPath(state, true);
        PatchEngine.CheckPath(file, false);
        if (!File.Exists(file)) return false;
        if (new FileInfo(file).Length != 0) throw new InvalidDataException("启动偏好校验失败。");
        return true;
    }

    // Validate BOTH launch preferences before publishing either the shortcut or ASAR.
    // Stash only our own empty marker files; move them back if any later guard fails.
    private void StageMarker(string file, ref string staged)
    {
        if (!HasMarker(file)) return;
        Guard();
        string tmp = PatchEngine.Temp(file);
        File.Move(file, tmp);
        staged = tmp;
        if (!HasMarker(tmp)) throw new InvalidDataException("启动偏好已变化。");
    }
    private void EndMarker(string file, string staged, bool committed)
    {
        if (staged == null) return;
        if (committed) { PatchEngine.Clean(staged); return; }
        if (!HasMarker(file)) File.Move(staged, file);
        else if (HasMarker(staged)) PatchEngine.Clean(staged);
    }

    private void Guard()
    {
        busy = running();
        if (busy) throw new InvalidOperationException();
    }

    private bool Open()
    {
        try { start(); Started = true; return true; }
        catch (Exception) { return Error("launch", "暂时无法打开 Cherry Studio", "请确认官方更新已经结束，再点“直接打开”。如果仍然失败，请用官方安装包修复当前版本。"); }
    }

    private bool Error(string code, string title, string detail)
    {
        fault = code; Title = title; Detail = detail; return false;
    }

    private bool Describe()
    {
        if (IsSetup) {
            Title = busy ? "请先退出 Cherry Studio" : kind == "old" ? "升级到增强版 V3.5.4" : "安装 Cherry Studio 增强版 V3.5.4";
            Detail = busy ? "请先保存工作，从系统托盘完全退出 Cherry Studio，再点“重新检查”。安装器不会关闭正在运行的会话。" :
                "此为非官方增强。将先备份官方原件或验证已有备份，再应用增强并打开程序。\r\n\r\n" +
                "启动器位置  %LOCALAPPDATA%\\CherryRetry\\CherryPlus.exe\r\n" +
                "安装时会保留已识别的旧启动器，创建或复用桌面入口。按住 Shift 双击入口可还原。";
            return false;
        }
        Title = direct ? "此版本已选择直接启动" : kind == "current" ? "增强功能已启用" : kind == "old" ? "可升级增强功能" : "可启用增强功能";
        Detail = busy ? "点“直接打开”回到当前会话。要重新检查或还原，请先从系统托盘完全退出 Cherry Studio，再点击相应按钮。" :
            direct ? "普通双击会直接打开当前程序。点“重新检查”可尝试启用增强功能。官方更新后会自动重新判断。" :
            CanRestore ? "“重新检查”会检查增强功能并打开程序。“还原并打开”会恢复同版本原件，保留用户设置，并让此版本以后直接启动。" :
            "点“重新检查”会先验证兼容性，匹配后自动备份并启用增强功能。也可以直接打开当前程序。";
        return false;
    }

    private string Module(string message)
    {
        // Strict allowlist: never put filesystem paths, API text or arbitrary exception messages on the clipboard.
        foreach (var label in new [] { "启动器", "备份", "模型重试", "用户偏好", "智能体", "密钥管理", "服务商", "通用设置", "主程序", "版本", "封包", "校验", "ASAR" })
            if (message.IndexOf(label, StringComparison.OrdinalIgnoreCase) >= 0) return label;
        return "程序结构";
    }

    internal bool Run(PlusAction action)
    {
        // An external double-click never installs anything without a successful inspection and consent.
        if (IsSetup && action != PlusAction.Install && action != PlusAction.Direct) action = PlusAction.Inspect;
        bool installing = action == PlusAction.Install;
        if (installing && !CanInstall) return false;
        bool rememberChoice = action == PlusAction.Direct && CanRemember;
        string expected = hash;
        bool changed = false, restoring = action == PlusAction.Restore;
        try {
            busy = running();
            if (!CanOpen) return Error("missing", "找不到完整的 Cherry Studio", "请先等官方更新完成。若仍找不到程序，请修复本机 Cherry Studio 安装，再点“重新检查”。");
            // Electron routes a second invocation to the current window. Never change files here.
            if (action == PlusAction.Start && busy) return Open();
            if (action == PlusAction.Direct && (!rememberChoice || busy)) return Open();
            if (busy && action != PlusAction.Inspect) return Describe();
            fault = ""; direct = false; kind = "unknown"; hash = "";
            var vi = FileVersionInfo.GetVersionInfo(exe);
            version = vi.FileMajorPart + "." + vi.FileMinorPart + "." + vi.FileBuildPart;
            hash = PatchEngine.HashFile(archive);
            string marker = Marker(hash);
            direct = HasMarker(marker);
            if ((installing || restoring || rememberChoice) && !String.Equals(expected,hash,StringComparison.OrdinalIgnoreCase))
                return Error("changed", "程序已更新", "本次操作已取消。请点“重新检查”，按当前版本重新判断。");
            if (rememberChoice) { Remember(hash); return Open(); }
            if (action == PlusAction.Start && direct) return Open();
            if (action == PlusAction.Inspect) {
                if (direct && !IsSetup && hash != PatchEngine.Stock) return Describe();
                kind = PatchEngine.Inspect(exe, archive, originals, hash);
                if (IsSetup && !busy) setup.Inspect();
                return Describe();
            }
            if (action == PlusAction.Start && PatchEngine.AlreadyApplied(exe, originals, hash)) {
                kind = "current";
                return Open();
            }
            Guard();
            if (restoring) {
                // A successful restore must stay restored on the next ordinary start. Reserve the
                // stock preference only after validation and roll it back if the swap is blocked.
                bool created = false, previous = direct;
                try {
                    hash = PatchEngine.Restore(exe, archive, originals, hash, Guard,
                        delegate { created = Remember(PatchEngine.Stock); });
                    changed = true; kind = "stock";
                } finally {
                    if (!changed) {
                        direct = previous;
                        string stockMarker = Marker(PatchEngine.Stock);
                        if (created && HasMarker(stockMarker)) File.Delete(stockMarker);
                    }
                }
            } else {
                string sourceStaged = null, targetStaged = null, target = null;
                try {
                    using (LauncherInstall transaction = installing ? setup : null) {
                        hash = PatchEngine.Apply(exe, archive, originals, hash, Guard, transaction, delegate(string next) {
                            target = Marker(next);
                            HasMarker(target);
                            StageMarker(marker, ref sourceStaged);
                            if (target != marker) StageMarker(target, ref targetStaged);
                            Guard();
                        });
                        changed = true;
                        if (transaction != null) { transaction.Accept(); setup = null; }
                    }
                    direct = false; kind = "current";
                } finally {
                    try { EndMarker(target, targetStaged, changed); }
                    finally { EndMarker(marker, sourceStaged, changed); }
                }
            }
            return Open();
        } catch (Exception e) {
            if (busy) return Error("running", "请先退出 Cherry Studio", "从系统托盘退出后，再点击相应按钮。当前会话保持不变，“直接打开”可以回到会话。");
            if (changed || rememberChoice) return Error("state", "启动偏好未能保存", "请检查用户目录可用空间。可以直接打开当前程序，本次选择可能需要重新设置。");
            if (e is InvalidDataException) {
                string area = Module(e.Message);
                string solution = restoring || area == "备份" ? "还原需要同一版本且完整的备份。建议用官方安装包修复，原文件已保留。" :
                    "已保留当前程序。选择“直接打开并记住”后，这一版不再提示。更新后会自动重查，也可按住 Shift 双击快捷方式重新检查。";
                if (IsSetup && area != "备份") solution = "仅支持已验证的官方 Windows 2.2.8 x64 版本。请确认安装完整，或使用相应版本的增强启动器。";
                if (area == "启动器") solution = "无法确认固定目录中的文件或桌面入口。请检查 %LOCALAPPDATA%\\CherryRetry 内的同名文件及桌面权限。不会覆盖无法识别的启动器。";
                else if (CanRestore && !restoring && !IsSetup) solution = "保留现有增强版，可直接打开。复制诊断信息可帮助适配新版，或还原同版本原件。";
                if (direct && !IsSetup && area != "备份" && area != "启动器") solution = "已保留当前程序和直接启动选择。请在官方更新结束后重新检查，或使用与此版本匹配的启动器。";
                return Error(area == "备份" || area == "启动器" ? "integrity" : "compatibility", area + "未通过兼容检查", solution);
            }
            if (e is UnauthorizedAccessException) return Error("access", "无法写入安装目录", "请确认使用的是当前用户的安装。可以直接打开当前程序，或复制诊断信息供排查。");
            return Error("io", "暂时无法完成检查", "官方更新可能仍在进行。请稍后重新检查，并确认磁盘空间充足。也可以直接打开当前程序。");
        }
    }
}

internal sealed class PlusPanel : Form
{
    private readonly PlusSession session;
    private readonly Label heading = new Label(), summary = new Label(), detail = new Label(), feedback = new Label();
    private readonly Button open = new Button(), retry = new Button(), restore = new Button(), copy = new Button(), cancel = new Button(), install = new Button();
    private bool working;
    private readonly Color green = Color.FromArgb(0,116,79);

    private void Put(Control c, int x, int y, int w, int h)
    {
        c.SetBounds(x, y, w, h); Controls.Add(c);
    }
    private void AddButton(Button b, string text, int x, int y, int w)
    {
        b.Text = text;
        b.FlatStyle = FlatStyle.Flat;
        b.FlatAppearance.BorderColor = Color.FromArgb(210,217,215);
        b.BackColor = Color.White;
        b.Cursor = Cursors.Hand;
        Put(b,x,y,w,35);
    }
    internal PlusPanel(PlusSession model)
    {
        session = model;
        SuspendLayout();
        Text = "Cherry Studio 增强版 V3.5.4";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        StartPosition = FormStartPosition.CenterScreen;
        MaximizeBox = false; MinimizeBox = false;
        Font = new Font("Microsoft YaHei UI",9.0F);
        AutoScaleDimensions = new SizeF(96F,96F); AutoScaleMode = AutoScaleMode.Dpi;
        BackColor = Color.White; ForeColor = Color.FromArgb(34,43,41);
        ClientSize = new Size(540,316);
        heading.Font = new Font(Font.FontFamily,13,FontStyle.Bold);
        summary.ForeColor = Color.FromArgb(85,99,94);
        Put(heading,22,18,498,30); Put(summary,23,54,495,24);
        Put(detail,23,86,495,104); Put(feedback,23,192,495,25);
        feedback.ForeColor = green;
        AddButton(open,"直接打开",366,261,150);
        AddButton(retry,"重新检查",24,218,108);
        AddButton(restore,"还原并打开",142,218,118);
        AddButton(copy,"复制诊断",270,218,105);
        AddButton(cancel,"取消",270,261,86);
        AddButton(install,"一键安装并打开",366,261,150);
        install.FlatAppearance.BorderColor = green; install.BackColor = green; install.ForeColor = Color.White;
        install.FlatAppearance.MouseOverBackColor = Color.FromArgb(0,98,66);
        install.Click += delegate { Execute(PlusAction.Install); };
        open.Click += delegate { Execute(PlusAction.Direct); };
        retry.Click += delegate { Execute(session.IsSetup ? PlusAction.Inspect : PlusAction.Retry); };
        restore.Click += delegate { Execute(PlusAction.Restore); };
        copy.Click += delegate {
            try { Clipboard.SetText(session.Report); feedback.Text = "已复制版本和检查结果，不含密钥或用户路径。"; }
            catch { feedback.Text = "剪贴板暂不可用，请稍后重试。"; }
        };
        cancel.DialogResult = DialogResult.Cancel; CancelButton = cancel;
        cancel.Click += delegate { if (!working) Close(); };
        FormClosing += delegate(object sender, FormClosingEventArgs e) {
            if (working && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
        };
        ShowStatus(); ResumeLayout(true);
    }
    private void ShowStatus()
    {
        heading.Text = session.Title;
        heading.ForeColor = session.Problem ? Color.FromArgb(154,76,4) : green;
        summary.Text = session.Summary; detail.Text = session.Detail;
        open.Text = session.CanRemember ? "直接打开并记住" : "直接打开";
        open.Enabled = session.CanOpen;
        restore.Visible = session.CanRestore && !session.IsSetup;
        copy.Left = session.CanRestore && !session.IsSetup ? cancel.Left : restore.Left;
        install.Visible = session.IsSetup;
        install.Enabled = session.CanInstall;
        open.Location = new Point(install.Left, session.IsSetup ? retry.Top : install.Top);
        open.FlatAppearance.BorderColor = session.IsSetup ? Color.FromArgb(210,217,215) : green;
        open.BackColor = session.IsSetup ? Color.White : green;
        open.ForeColor = session.IsSetup ? ForeColor : Color.White;
        open.FlatAppearance.MouseOverBackColor = session.IsSetup ? Color.WhiteSmoke : Color.FromArgb(0,98,66);
        AcceptButton = session.IsSetup ? (session.CanInstall ? install : retry) : (open.Enabled ? open : retry);
        ActiveControl = (Control)AcceptButton;
    }
    private async void Execute(PlusAction action)
    {
        if (working) return;
        working = true; feedback.Text = action == PlusAction.Install ? "正在校验、备份并安装，请稍候…" : "正在处理，请稍候…";
        foreach (Button b in new [] { open,retry,restore,copy,cancel,install }) b.Enabled = false;
        // Shell Link is an apartment-threaded COM object. Keep the UI responsive during validation.
        var done = new TaskCompletionSource<bool>();
        var worker = new Thread(new ThreadStart(delegate { done.SetResult(session.Run(action)); }));
        worker.SetApartmentState(ApartmentState.STA);
        worker.Start();
        bool launched = await done.Task;
        working = false;
        if (IsDisposed) return;
        if (launched) { Close(); return; }
        foreach (Button b in new [] { open,retry,restore,copy,cancel,install }) b.Enabled = true;
        feedback.Text = ""; ShowStatus();
    }
}
