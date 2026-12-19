using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;

// Only the interactive external launcher constructs this transaction. The paths are never CLI inputs.
internal sealed class LauncherInstall : IDisposable
{
    private const string Released354 = "a06815aea20a685d7cea9049b63c943abc065c07230620223b1ab52cc44bdcb8";
    private const string Released353 = "af07615114e656bcdd6357dc97f8c6a570f0286f52b9c84ab1ede144554651a9";
    private const string Released352 = "962ef5ce36dbdcc1f1a41863195307f8d5bfcad5c148e9b9647e106e03143d33";
    private const string Released351 = "2c7b60da690acd5527fe1b6bf4d945539a956a422d3152af16453edb6a3127b2";
    private const string Released350 = "bb99e8a6de90f7d487c7b57375eb594ff7167082482c91ce81044156fd387850";
    private const string Preview350B = "63c6dad4d4bfdc67d39a16b7bdc57620b4217281431b3efbc2ac8247f6527802";
    private const string Preview350A = "ad3d96bad18ec60f98d03ebd1b1e8b642af2984d46c2ea5a89c2f2b6a7e27cbd";
    private const string Old349 = "209baafd2386f1dfa9870d528acaf3bd30192dc8ab7e45b879e5d9a1fba00cf4";
    private const string Old348 = "1472cc790055dacd7e6cc60f5943522d7f2ef7b709f7640405edc1530e8e8214";
    private const string Old347 = "fc9a13d087691ab42029d0ad3a7b0434cec53eebca7a243fa7d0741c61c2b667";
    private const string Old346 = "f725e8cdfbaecb177402932ef9e652c35f13eda9a2937e0ce2b7b9bfd9c4866e";
    private const string Old345 = "680a0cfe57fa1090fd850d4ce3039b8360b331a133099660c36053f172e98662";
    private const string Old3 = "97fa9967cdff269176b51dd092b112bb27bc1790d0049570214cb7796e5ee871";
    internal const string Caption = "Cherry Studio 增强版";
    private readonly string source, root, desktop, sharedDesktop, destination;
    private string installedHash, previousHash, saved, createdLink, linkHash;
    private bool replaced, accepted;

    internal LauncherInstall(string file, string directory, string userDesktop, string commonDesktop)
    {
        source = file;
        root = directory;
        desktop = userDesktop;
        sharedDesktop = commonDesktop;
        destination = Path.Combine(directory, "CherryPlus.exe");
    }

    internal static bool IsInstalled(string file, string directory)
    {
        return String.Equals(Path.GetFullPath(file), Path.GetFullPath(Path.Combine(directory, "CherryPlus.exe")),
                             StringComparison.OrdinalIgnoreCase);
    }

    private static void Require(bool ok)
    {
        if (!ok) throw new InvalidDataException("启动器或桌面入口发生变化，已停止安装。");
    }

    private static string Existing(string file)
    {
        PatchEngine.CheckPath(file, false);
        return File.Exists(file) ? PatchEngine.HashFile(file) : null;
    }

    internal void Inspect()
    {
        PatchEngine.CheckPath(root, true);
        Require(!String.IsNullOrEmpty(desktop) && Directory.Exists(desktop));
        installedHash = PatchEngine.HashFile(source);
        previousHash = Existing(destination);
        // A similar file name, icon or version string is not proof of ownership.
        Require(previousHash == null || previousHash == installedHash || previousHash == Released354 || previousHash == Released353 || previousHash == Released352 || previousHash == Released351 || previousHash == Released350 || previousHash == Preview350B || previousHash == Preview350A || previousHash == Old349 || previousHash == Old348 || previousHash == Old347 || previousHash == Old346 || previousHash == Old345 || previousHash == Old3);
        if (previousHash != null && previousHash != installedHash) {
            string legacy = Path.Combine(root, "legacy");
            PatchEngine.CheckPath(legacy, true);
            saved = Path.Combine(legacy, "CherryPlus-" + previousHash + ".exe");
            string existing = Existing(saved);
            Require(existing == null || existing == previousHash);
        }
    }

    private static string Stage(string input, string target, string digest)
    {
        string temp = PatchEngine.Temp(target);
        try {
            File.Copy(input, temp, false);
            Require(PatchEngine.HashFile(temp) == digest);
            return temp;
        } catch { PatchEngine.Clean(temp); throw; }
    }

    private void PublishExe(Action guard)
    {
        if (previousHash == installedHash) return;
        guard();
        Directory.CreateDirectory(root);
        if (previousHash != null) {
            Directory.CreateDirectory(Path.GetDirectoryName(saved));
            if (!File.Exists(saved)) {
                string copy = Stage(destination, saved, previousHash);
                try { File.Move(copy, saved); } finally { PatchEngine.Clean(copy); }
            }
            Require(Existing(saved) == previousHash);
        }
        string staged = Stage(source, destination, installedHash);
        try {
            guard();
            Require(Existing(destination) == previousHash);
            if (previousHash == null) File.Move(staged, destination);
            else File.Replace(staged, destination, null);
            replaced = true;
        } finally { PatchEngine.Clean(staged); }
    }

    private bool HasShortcut(string folder)
    {
        if (String.IsNullOrEmpty(folder) || !Directory.Exists(folder)) return false;
        foreach (string path in Directory.EnumerateFiles(folder, "*.lnk", SearchOption.TopDirectoryOnly)) {
            if (Shortcut.PointsTo(path, destination)) return true;
        }
        return false;
    }

    private void PublishShortcut(Action guard)
    {
        if (HasShortcut(desktop) || HasShortcut(sharedDesktop)) return;
        // Never edit existing shortcuts, including broken ones and the official entry.
        string file = null;
        for (int i = 1; i <= 100; i++) {
            string name = Caption + (i == 1 ? "" : " (" + i + ")") + ".lnk";
            string candidate = Path.Combine(desktop, name);
            if (File.Exists(candidate) || Directory.Exists(candidate)) continue;
            if (!String.IsNullOrEmpty(sharedDesktop) && File.Exists(Path.Combine(sharedDesktop, name))) continue;
            file = candidate;
            break;
        }
        Require(file != null);
        string temp = PatchEngine.Temp(file) + ".lnk";
        try {
            guard();
            Shortcut.Create(temp, destination);
            Require(Shortcut.PointsTo(temp, destination));
            linkHash = PatchEngine.HashFile(temp);
            guard();
            File.Move(temp, file);
            createdLink = file;
        } finally { PatchEngine.Clean(temp); }
    }

    // Publish after the application and backup have passed preflight, before the ASAR swap.
    internal void Publish(Action guard)
    {
        Inspect();
        guard();
        PublishExe(guard);
        Require(Existing(destination) == installedHash);
        PublishShortcut(guard);
        guard();
    }

    internal void Accept() { accepted = true; }

    public void Dispose()
    {
        if (accepted) return;
        // Undo only files this attempt published and only while their contents still match.
        try {
            if (createdLink != null && Existing(createdLink) == linkHash) File.Delete(createdLink);
        } finally {
            if (replaced && Existing(destination) == installedHash) {
                if (previousHash == null) File.Delete(destination);
                else {
                    string staged = Stage(saved, destination, previousHash);
                    try { File.Replace(staged, destination, null); } finally { PatchEngine.Clean(staged); }
                }
            }
            createdLink = null;
            replaced = false;
        }
    }

    // Native Shell Link, no shell commands, scripting host, Resolve(), or writes on inspection.
    private static class Shortcut
    {
        [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
        private class ShellLink { }

        [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
        private interface IShellLinkW
        {
            void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int max, IntPtr data, uint flags);
            void GetIDList(out IntPtr list);
            void SetIDList(IntPtr list);
            void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder description, int max);
            void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string description);
            void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder directory, int max);
            void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string directory);
            void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int max);
            void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
            void GetHotkey(out short key);
            void SetHotkey(short key);
            void GetShowCmd(out int command);
            void SetShowCmd(int command);
            void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int max, out int index);
            void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
            void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
            void Resolve(IntPtr window, uint flags);
            void SetPath([MarshalAs(UnmanagedType.LPWStr)] string path);
        }

        internal static bool PointsTo(string file, string destination)
        {
            try {
                if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) return false;
                var link = (IShellLinkW)new ShellLink();
                try {
                    ((IPersistFile)link).Load(file, 0);
                    var path = new StringBuilder(32768);
                    var args = new StringBuilder(32768);
                    link.GetPath(path, path.Capacity, IntPtr.Zero, 4); // SLGP_RAWPATH
                    link.GetArguments(args, args.Capacity);
                    return args.Length == 0 && String.Equals(Environment.ExpandEnvironmentVariables(path.ToString()),
                                                              destination, StringComparison.OrdinalIgnoreCase);
                } finally { Marshal.FinalReleaseComObject(link); }
            } catch (COMException) { return false; }
              catch (IOException) { return false; }
              catch (UnauthorizedAccessException) { return false; }
              catch (ArgumentException) { return false; }
        }

        internal static void Create(string file, string destination)
        {
            var link = (IShellLinkW)new ShellLink();
            try {
                link.SetPath(destination);
                link.SetWorkingDirectory(Path.GetDirectoryName(destination));
                link.SetDescription(Caption + "（按住 Shift 双击可维护或还原）");
                link.SetIconLocation(destination, 0);
                ((IPersistFile)link).Save(file, true);
            } finally { Marshal.FinalReleaseComObject(link); }
        }
    }
}
