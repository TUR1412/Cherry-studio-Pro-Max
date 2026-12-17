using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Windows.Forms;
using System.Drawing;
using System.Drawing.Imaging;
using System.Web.Script.Serialization;

// Compiled only into TestLauncher.exe. With no historical ASAR available, register one
// synthetic fixture in the test process after checking that normal detection rejects it.
public static partial class PatchEngine {
    internal static bool LegacyFixture(string digest,out string revision) {
        return LegacyRevisions.TryGetValue(digest,out revision);
    }
    internal static void RegisterFixture(string digest) {
        LegacyRevisions.Add(digest,"test-only-legacy");
    }
}

internal static class TestLauncher {
    const string Stock=PatchEngine.Stock;
    static void Assert(bool ok,string phase) {
        if(!ok)throw new Exception(phase);
        Console.WriteLine("PASS "+phase);
    }
    static string Hash(string file) {return PatchEngine.HashFile(file);}
    static void View(PlusSession session,string name) {
        using(var panel=new PlusPanel(session)) {
            panel.StartPosition=FormStartPosition.Manual;
            panel.Location=new Point(-24000,-24000);
            panel.ShowInTaskbar=false;
            panel.Opacity=0;
            panel.Show();panel.PerformLayout();panel.Update();
            using(var bitmap=new Bitmap(panel.Width,panel.Height)) {
                panel.DrawToBitmap(bitmap,new Rectangle(0,0,panel.Width,panel.Height));
                if(Environment.GetEnvironmentVariable("CHERRY_PREVIEW")=="1")bitmap.Save(name+".png",ImageFormat.Png);
            }
            if(session.CanInstall) {
                Assert(((Button)panel.AcceptButton).Text=="一键安装并打开","explicit installation button");
                ((Button)panel.CancelButton).PerformClick();
                Assert(!panel.Visible && !session.Started,"cancel closes setup without a launch");
            } else panel.Hide();
        }
    }
    static bool ClickInstall(PlusSession session) {
        using(var panel=new PlusPanel(session)) {
            panel.StartPosition=FormStartPosition.Manual;
            panel.Location=new Point(-24000,-24000);
            panel.ShowInTaskbar=false;panel.Opacity=0;
            panel.Show();
            var install=(Button)panel.AcceptButton;
            install.PerformClick();
            var timeout=Stopwatch.StartNew();
            while(panel.Visible && !install.Enabled && !session.Problem) {
                if(timeout.Elapsed.TotalSeconds>120)throw new TimeoutException("Install button did not finish");
                Application.DoEvents();System.Threading.Thread.Sleep(15);
            }
            return !panel.Visible && session.Started;
        }
    }
    static void WriteReceipt(string dir,string digest,string revision) {
        var receipt=new PatchEngine.Receipt {stock=Stock,patched=digest,version=PatchEngine.Version,revision=revision};
        File.WriteAllText(Path.Combine(dir,digest+".json"),new JavaScriptSerializer().Serialize(receipt),new UTF8Encoding(false));
    }
    static void FlipByte(string path) {
        using(var fs=File.Open(path,FileMode.Open,FileAccess.ReadWrite)) {
            fs.Position=fs.Length-1;
            int b=fs.ReadByte();fs.Position--;fs.WriteByte((byte)(b^1));
        }
    }
    static void NextVersion(string path) {
        // In the pinned original package.json is at the end of the ASAR. Change only its version.
        using(var fs=File.Open(path,FileMode.Open,FileAccess.ReadWrite)) {
            var bytes=new byte[16384];long begin=fs.Length-bytes.Length;
            fs.Position=begin;
            if(fs.Read(bytes,0,bytes.Length)!=bytes.Length)throw new EndOfStreamException();
            const string token="\"name\": \"CherryStudio\",\n  \"version\": \"2.2.8\"";
            int index=Encoding.ASCII.GetString(bytes).IndexOf(token,StringComparison.Ordinal);
            if(index<0)throw new InvalidDataException("package.json fixture");
            fs.Position=begin+index+token.Length-2;fs.WriteByte((byte)'9');
        }
    }
    [STAThread] static int Main(string[] args) {
        // TestLauncher.exe [node-sha256|-] [official-app-directory|-] [legacy-asar|installed|-] [known-old-launcher]
        string lab=Path.Combine(Path.GetTempPath(),"CherryPlus-test-"+Guid.NewGuid().ToString("N"));
        try {
            Application.EnableVisualStyles();
            Directory.CreateDirectory(lab);
            Run(args,lab);
            return 0;
        } catch(Exception ex) {Console.WriteLine(ex.ToString());return 1;}
        finally {if(Directory.Exists(lab))Directory.Delete(lab,true);}
    }
    static void Run(string[] args,string lab) {
        string home=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        bool externalStock=args.Length>1 && args[1]!="-";
        string sourceExe=externalStock?Path.Combine(Path.GetFullPath(args[1]),"Cherry Studio.exe"):Program.Locate(home);
        string sourceAsar=Path.Combine(Path.GetDirectoryName(sourceExe),"resources","app.asar");
        string sourceHash=Hash(sourceAsar),stockFile=sourceAsar,oldFile=null,oldLauncher=null;
        string sourceDir=Path.Combine(home,"CherryRetry","originals");
        string revision;
        if(sourceHash!=Stock) {
            if(externalStock)throw new InvalidDataException("Pass a stock 2.2.8 x64 application directory");
            stockFile=Path.Combine(sourceDir,Stock+".asar");
            if(PatchEngine.LegacyFixture(sourceHash,out revision))oldFile=sourceAsar;
        }
        if(args.Length>2 && args[2]!="installed")oldFile=args[2]=="-"?null:Path.GetFullPath(args[2]);
        if(args.Length>2 && args[2]=="installed" && (oldFile==null || !File.Exists(Path.Combine(sourceDir,sourceHash+".json"))))throw new InvalidDataException("Installed legacy receipt unavailable");
        if(args.Length>3)oldLauncher=Path.GetFullPath(args[3]);
        string sourcePlus=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"CherryPlus.exe");
        string exe=Path.Combine(lab,"Cherry Studio.exe"),file=Path.Combine(lab,"resources","app.asar");
        string root=Path.Combine(lab,"CherryRetry"),originals=Path.Combine(root,"originals"),backup=Path.Combine(originals,Stock+".asar");
        string desktop=Path.Combine(lab,"Desktop"),launcher=Path.Combine(root,"CherryPlus.exe");
        string collision=Path.Combine(desktop,LauncherInstall.Caption+".lnk");
        Directory.CreateDirectory(desktop);Directory.CreateDirectory(Path.GetDirectoryName(file));
        File.Copy(sourceExe,exe);File.Copy(stockFile,file);
        Assert(Hash(file)==Stock && !Directory.Exists(root),"stock copy, no saved state or backups");
        Assert(FileVersionInfo.GetVersionInfo(sourcePlus).FileVersion=="3.5.1.0" && PatchEngine.Revision=="cherry-local-3.5.1","single-file launcher version");
        bool busy=false;int opens=0;
        Func<LauncherInstall> install=()=>new LauncherInstall(sourcePlus,root,desktop,null);
        Func<PlusSession> external=()=>new PlusSession(exe,root,()=>busy,()=>{opens++;},install());
        Func<PlusSession> installed=()=>new PlusSession(exe,root,()=>busy,()=>{opens++;});
        var s=installed();
        s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==10 && !Directory.Exists(root) && opens==0,"stock --check is read-only");
        busy=true;
        Assert(s.Run(PlusAction.Start)&&opens==1&&!Directory.Exists(root),"installed launcher activates a running app only");
        var setup=external();setup.Run(PlusAction.Inspect);
        Assert(!setup.CanInstall && !setup.Run(PlusAction.Install) && !Directory.Exists(root),"external install blocked during session");
        busy=false;
        Assert(!setup.Run(PlusAction.Start) && setup.CanInstall && !Directory.Exists(root),"external double-click waits for consent");
        Assert(!setup.Run(PlusAction.Retry) && !Directory.Exists(root) && Hash(file)==Stock,"setup recheck alone does not install");
        View(setup,"install-preview");
        Assert(!Directory.Exists(root) && Directory.GetFiles(desktop).Length==0,"cancel leaves no files");
        File.WriteAllText(collision,"unrelated desktop file");
        var watch=Stopwatch.StartNew();
        bool ok=ClickInstall(setup);
        if(!ok)Console.WriteLine(setup.Report);
        Assert(ok&&opens==2,"one-click install and launch");
        string fresh=Hash(file),receipt=Path.Combine(originals,fresh+".json");
        Console.WriteLine("V3.5.1 "+fresh+" / "+watch.ElapsedMilliseconds+" ms");
        Assert(fresh!=Stock && Hash(backup)==Stock && File.Exists(receipt),"verified original backup and receipt");
        if(args.Length>0 && args[0]!="-")Assert(String.Equals(fresh,args[0],StringComparison.OrdinalIgnoreCase),"identical to tested Node build");
        Assert(Hash(launcher)==Hash(sourcePlus) && LauncherInstall.IsInstalled(launcher,root) && !LauncherInstall.IsInstalled(sourcePlus,root),"fixed launcher path");
        string link=Path.Combine(desktop,LauncherInstall.Caption+" (2).lnk");
        Assert(File.Exists(link) && File.ReadAllText(collision)=="unrelated desktop file","desktop collision preserved");
        string linkHash=Hash(link);
        using(var installer=install()){installer.Publish(()=>{});installer.Accept();}
        Assert(Directory.GetFiles(desktop).Length==2 && Hash(link)==linkHash,"desktop link to installed launcher reused without edits");
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==0 && s.CanRestore && s.Mode.Contains("V3.5.1"),"current version recognized by full check");
        View(s,"maintenance-preview");
        watch.Restart();Assert(s.Run(PlusAction.Start)&&opens==3,"repeat launch with no prompt");
        Console.WriteLine("Fast path "+watch.ElapsedMilliseconds+" ms");
        busy=true;
        Assert(!s.Run(PlusAction.Retry)&&!s.Run(PlusAction.Restore)&&Hash(file)==fresh&&opens==3,"maintenance cannot modify running session");
        busy=false;
        int guards=0;bool stopped=false;
        try {PatchEngine.Restore(exe,file,originals,fresh,()=>{if(++guards==3)throw new InvalidOperationException();});}
        catch(InvalidOperationException){stopped=true;}
        Assert(stopped&&Hash(file)==fresh,"guard blocks replace when app starts during restore");
        FlipByte(backup);string broken=Hash(backup);
        var corrupt=installed();corrupt.Run(PlusAction.Inspect);
        Assert(corrupt.CheckCode==21 && !corrupt.CanRestore && !s.Run(PlusAction.Restore) && Hash(file)==fresh && Hash(backup)==broken,"damaged backup blocks check and restore without overwrite");
        FlipByte(backup);
        string receiptJson=File.ReadAllText(receipt);
        File.WriteAllText(receipt,receiptJson.Replace(Stock,new string('a',64)));
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==21&&!s.Run(PlusAction.Retry)&&Hash(file)==fresh,"wrong backup identity rejected");
        File.WriteAllText(receipt,receiptJson);
        string marker=Path.Combine(root,"state","direct-"+Stock+".flag");
        Directory.CreateDirectory(Path.GetDirectoryName(marker));
        File.WriteAllText(marker,"unrelated flag");
        s=installed();s.Run(PlusAction.Inspect);
        Assert(!s.Run(PlusAction.Restore)&&Hash(file)==fresh && File.ReadAllText(marker)=="unrelated flag","preference conflict prevents partial restore");
        File.Delete(marker);
        var interruptedRestore=new PlusSession(exe,root,()=>File.Exists(marker),()=>{opens++;});
        interruptedRestore.Run(PlusAction.Inspect);
        Assert(!interruptedRestore.Run(PlusAction.Restore) && !File.Exists(marker) && Hash(file)==fresh,"late session start rolls back reserved direct launch preference");
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.Run(PlusAction.Restore)&&Hash(file)==Stock,"restore original byte for byte");
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==12 && s.Run(PlusAction.Start) && Hash(file)==Stock,"restore remembered across launches");
        string freshMarker=Path.Combine(root,"state","direct-"+fresh+".flag");
        File.WriteAllText(freshMarker,"not managed");
        Assert(!s.Run(PlusAction.Retry)&&Hash(file)==Stock&&File.Exists(marker)&&File.ReadAllText(freshMarker)=="not managed","invalid target launch preference blocks activation before commit");
        File.WriteAllText(freshMarker,"");
        var interruptedApply=new PlusSession(exe,root,()=>!File.Exists(freshMarker),()=>{opens++;});
        interruptedApply.Run(PlusAction.Inspect);
        Assert(!interruptedApply.Run(PlusAction.Retry)&&Hash(file)==Stock&&File.Exists(marker)&&File.Exists(freshMarker),"late client launch restores both preferences");
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.Run(PlusAction.Retry)&&Hash(file)==fresh&&!File.Exists(marker)&&!File.Exists(freshMarker),"explicit recheck reapplies enhancement and commits preferences");
        Assert(PatchEngine.Restore(exe,file,originals,fresh,()=>{})==Stock && Hash(file)==Stock,"second rollback");
        FlipByte(backup);broken=Hash(backup);
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==21 && !s.Run(PlusAction.Retry) && Hash(file)==Stock && Hash(backup)==broken,"damaged backup blocks reinstallation");
        FlipByte(backup);
        s=external();s.Run(PlusAction.Inspect);
        Assert(s.CanInstall,"stock eligible before simulated official upgrade");
        NextVersion(file);string future=Hash(file);
        Assert(!s.Run(PlusAction.Install) && Hash(file)==future,"update between consent and installation cancels install");
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==21 && !s.Run(PlusAction.Start) && s.CanRemember && Hash(file)==future && !File.Exists(Path.Combine(originals,future+".asar")),"simulated 2.2.9 update is neither patched nor backed up");
        Assert(!s.Report.Contains(home)&&!s.Report.Contains(lab),"diagnostics omit user paths");View(s,"conflict-preview");
        Assert(s.Run(PlusAction.Direct)&&installed().Run(PlusAction.Start)&&Hash(file)==future,"remember direct launch for this exact build");
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==12 && !s.Run(PlusAction.Retry) && Hash(file)==future,"explicit retry of a remembered incompatible build remains safe");
        File.Copy(backup,file,true);
        FlipByte(exe);
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==21 && !s.Run(PlusAction.Retry) && Hash(file)==Stock,"unknown host with matching version resources refused");
        FlipByte(exe);
        FlipByte(file);string unknown=Hash(file);
        WriteReceipt(originals,unknown,PatchEngine.Revision);
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==21 && !s.Run(PlusAction.Restore)&&Hash(file)==unknown,"forged receipt cannot authorize overwriting an unknown archive");
        File.Delete(Path.Combine(originals,unknown+".json"));
        string legacy;
        if(oldFile!=null) {
            File.Copy(oldFile,file,true);legacy=Hash(file);
            Assert(PatchEngine.LegacyFixture(legacy,out revision),"recognized real legacy ASAR "+legacy);
        } else {
            File.Copy(backup,file,true);
            using(var stream=File.Open(file,FileMode.Append))stream.WriteByte(1);
            legacy=Hash(file);
            s=installed();s.Run(PlusAction.Inspect);
            Assert(s.CheckCode==21,"synthetic legacy fixture initially unknown");
            PatchEngine.RegisterFixture(legacy);revision="test-only-legacy";
        }
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==21 && !s.Run(PlusAction.Start) && Hash(file)==legacy,"old patch without a receipt remains untouched");
        string oldReceipt=Path.Combine(originals,legacy+".json");
        if(oldFile==sourceAsar&&File.Exists(Path.Combine(sourceDir,legacy+".json")))File.Copy(Path.Combine(sourceDir,legacy+".json"),oldReceipt);
        else WriteReceipt(originals,legacy,revision);
        string oldReceiptHash=Hash(oldReceipt);
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.CheckCode==11 && s.CanRestore,"legacy upgrade available");
        FlipByte(backup);
        Assert(!s.Run(PlusAction.Start)&&Hash(file)==legacy,"legacy upgrade blocked by damaged backup");
        FlipByte(backup);
        Assert(installed().Run(PlusAction.Start)&&Hash(file)==fresh&&Hash(oldReceipt)==oldReceiptHash,"legacy upgrade via installed launcher keeps previous record");
        s=installed();s.Run(PlusAction.Inspect);
        Assert(s.Run(PlusAction.Restore)&&Hash(file)==Stock,"restore after legacy upgrade");
        File.WriteAllText(launcher,"unrelated fixed file");
        setup=external();setup.Run(PlusAction.Inspect);
        Assert(!setup.CanInstall && !setup.Run(PlusAction.Install) && File.ReadAllText(launcher)=="unrelated fixed file" && Hash(file)==Stock,"unrelated fixed launcher file preserved");
        File.Delete(launcher);File.Delete(link);
        if(oldLauncher!=null)File.Copy(oldLauncher,launcher);
        string earlier=oldLauncher==null?null:Hash(launcher);
        File.WriteAllText(freshMarker,"foreign");
        setup=external();setup.Run(PlusAction.Inspect);
        Assert(!setup.Run(PlusAction.Install)&&Hash(file)==Stock&&File.ReadAllText(freshMarker)=="foreign"&&!File.Exists(link)&&(earlier==null?!File.Exists(launcher):Hash(launcher)==earlier),"invalid target preference leaves legacy launcher and archive untouched");
        File.Delete(freshMarker);
        int before=opens;
        var interrupted=new PlusSession(exe,root,()=>File.Exists(link),()=>{opens++;},install());
        interrupted.Run(PlusAction.Inspect);
        Assert(interrupted.CanInstall && !interrupted.Run(PlusAction.Install) && interrupted.Title.Contains("请先退出") && opens==before && Hash(file)==Stock &&
               !File.Exists(link) && (earlier==null?!File.Exists(launcher):Hash(launcher)==earlier),
               "client starts during install, rollback link and launcher before ASAR swap");
        if(oldLauncher!=null) {
            setup=external();setup.Run(PlusAction.Inspect);
            Assert(setup.Run(PlusAction.Install) && Hash(launcher)==Hash(sourcePlus) && Hash(Path.Combine(root,"legacy","CherryPlus-"+earlier+".exe"))==earlier,"recognized old launcher retained before upgrade");
        }
        Assert(Hash(backup)==Stock&&Hash(stockFile)==Stock&&Hash(sourceAsar)==sourceHash,"stock backup and source inputs unchanged");
        Assert(Directory.GetFiles(lab,"*.tmp",SearchOption.AllDirectories).Length==0 && Directory.GetFiles(lab,"*.tmp.lnk",SearchOption.AllDirectories).Length==0,"temporary deployment files removed");
    }
}
