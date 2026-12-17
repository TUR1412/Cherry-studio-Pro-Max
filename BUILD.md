# Build & verification · 构建与验证

[简体中文](README.md) · [English](README.en.md) · [Changes](CHANGELOG.md)

## 兼容性 / Compatibility

仅接受已核验的官方 Windows x64 2.2.8 主程序和原版资源组合，或代码内识别、备份与安装记录均完整的历史补丁。不分发官方 ASAR。 / Only the verified stock Windows x64 2.2.8 pair or recognized prior patches with a valid backup and matching receipt are eligible. The stock archive is not distributed here.

| Object / 对象 | SHA-256 |
| --- | --- |
| Official `Cherry Studio.exe` | `ebb109164c4bc2675e05c80667d31cabfb8cb15f6942910e30be9f8c5a3bbb39` |
| Official `app.asar` | `743976864fbfd5abe28196dbcd7670aed1f8a7bbc38b25917c079bf245c7fe5a` |
| Generated `Rules.json` | `9f9370db166bb4d604df6d21b90a3b5b9f2db2ef9d546f3f003ca976acd3ba80` |
| Patched ASAR, 3.5.1 | `635bc328bab66b2514758a57a595389178ea60a4b04a00e77875a13c74912f1d` |
| Distributed `CherryPlus.exe` | `2c7b60da690acd5527fe1b6bf4d945539a956a422d3152af16453edb6a3127b2` |

哈希用于核对一致性，不是代码签名。 / A digest checks consistency; it is not a signature.

## 离线复核 / Offline verification

在干净的源码副本中操作。需要 Windows x64、Node.js 22、Bun 1.4、PowerShell 和 .NET Framework 4.8 的 x64 C# 编译器。使用官方原件或增强版自动备份；若非标准位置，可设置 `CHERRY_STOCK_ASAR` 指向经校验的官方原始文件。若 Git 客户端不支持 SHA-256 仓库，请下载标签对应的源码 ZIP。

Use a clean source copy on Windows x64 with Node.js 22, Bun 1.4, PowerShell and the .NET Framework 4.8 x64 C# compiler. The suite locates the official original or the launcher's verified backup. For another location, point `CHERRY_STOCK_ASAR` at that stock file. If your Git client lacks SHA-256 repository support, download the source ZIP for the tag.

```powershell
$ErrorActionPreference = 'Stop'
function Check-Exit { if ($LASTEXITCODE -ne 0) { throw "Check failed: $LASTEXITCODE" } }
node .\build-rules.cjs
Check-Exit
if ((Get-FileHash .\Rules.json).Hash -ne '9f9370db166bb4d604df6d21b90a3b5b9f2db2ef9d546f3f003ca976acd3ba80') { throw 'Rules mismatch' }
foreach ($suite in 'verify-ui','verify-keys','verify-batch','verify-drawer351','verify-protocols','verify-preview-order','verify-wire','verify-timing') {
  node ".\$suite.cjs"
  Check-Exit
}
bun .\self-test.mjs
Check-Exit
```

下列构建会**覆盖源码目录中的 EXE**。请在独立副本中执行。重编译后的时间戳和构建标识可能不同；核对内嵌规则及生成的 ASAR，而非要求重新编译的 EXE 哈希相同。

The following build **overwrites the EXE in the source directory**. Use a separate copy. Compiler timestamps and build IDs can differ. Compare the embedded rules and output ASAR, not the hash of your locally rebuilt EXE.

```powershell
.\build.ps1 -Test
Check-Exit
.\TestLauncher.exe 635bc328bab66b2514758a57a595389178ea60a4b04a00e77875a13c74912f1d
Check-Exit
```

`TestLauncher.exe` 使用临时安装目录、隔离桌面和模拟启动操作。若本机没有可用旧版本，测试使用合成样本。发布验证另在旧补丁安装环境中以 `installed` 模式提供已知旧启动器，覆盖升级、还原、运行保护、文件冲突与偏好回滚。不要提交生成的规则、测试器、安装记录、密钥、日志或本机目录。

`TestLauncher.exe` uses a temporary installation, isolated desktop and simulated launch actions. It can use a synthetic legacy fixture when no earlier build is available. Release checks additionally used `installed` mode and a known earlier launcher on a prior installation to cover upgrades, restore, active sessions, collisions and preference rollback. Never commit generated rules, test executables, receipts, credentials, logs or local paths.

## 运行诊断 / Read-only status

```powershell
(Start-Process .\CherryPlus.exe -ArgumentList '--check' -PassThru -Wait).ExitCode
```

| Code | 中文 | English |
| --- | --- | --- |
| 0 | 已应用，校验通过 | Current patch verified |
| 10 / 11 | 可安装原版 / 可升级旧版 | Eligible stock / eligible prior patch |
| 12 | 已记住直接启动 | Direct launch remembered |
| 20 / 21 / 22 | 缺少程序 / 校验失败 / 启动器忙 | Missing app / verification failed / launcher busy |

`--manage` 打开维护面板。只读检查不证明已运行的进程加载了新文件；请完全退出后再启动。 / `--manage` opens maintenance. A disk check alone cannot prove an existing process reloaded the app. Fully exit and relaunch.

## 代码地图 / Source map

```mermaid
flowchart LR
    A[Verified 2.2.8] --> B[build-rules.cjs]
    B --> C[Embedded rules]
    C --> D[PatchEngine + Asar]
    D --> E[Local app.asar]
    E --> F[Chat and Agent]
    F --> G[Classify and respect cooldown]
    G --> H[One safe attempt]
    H --> I[Commit or withdraw draft]
    D --> J[Original backup and receipt]
```

- `modules/match.cjs`, `timing.cjs`, `retry.cjs`, `stream.cjs`: 故障分类、退避、串行轮换和调度 / classification, pacing, serial rotation and scheduling.
- `modules/atomic.cjs`, `preview-order.cjs`, `settings.cjs`: 草稿隔离、工具边界和状态显示 / draft isolation, tool safety and status.
- `modules/health.cjs`, `key-controls.cjs`, `key-batch.cjs`, `drawer.cjs`, `protocols.cjs`: 健康记录、密钥操作与端点管理 / health history, key actions and endpoints.
- `tools/draw_assets.py`: 原创封面和模拟动图，独立于构建流程 / original cover and synthetic animation, separate from the build.

验证使用打包逻辑、模拟响应、虚拟密钥和本地安装副本，不代表任何在线服务的成功率，也不覆盖所有 Electron 视觉状态。 / Checks use packaged code, mocked responses, fictitious keys and isolated installation copies. They do not establish live provider availability or cover every Electron rendering state.
