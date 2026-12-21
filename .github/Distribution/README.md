# JobsRemoteKits · 开发者交付与验收

![Jobs出品，必属精品](https://picsum.photos/1500/400)

<!-- jobs-toc:start -->
<!-- jobs-toc:source {"v":2,"token":"[toc]"} -->
<details>
<summary>📚 目录（点击展开 / 收起）</summary>

- [🔥 前言](#%E5%89%8D%E8%A8%80)
- [一、按平台选包](#assets)
- [二、本机构建与验收](#run)
- [三、分支检查与版本草稿](#release)

</details>
<!-- jobs-toc:end -->

---

## 🔥 <span id="前言">前言</span>

> 当前总行数：25（有效行，不计空行、以 # 开头的行和代码围栏行，代码正文计入）

要接入屏幕协作，请按平台取用一个开发包，先核对压缩包与同版 `SHA256SUMS`，再解压到新目录。宿主按[会话约定](../../README.md#api)完成身份校验、权限确认和资源回收。SDK 本身不授予设备访问权。打包器从[项目代码](../../代码/项目代码/README.md)和[接入示例](../../代码/接入示例/README.md)取源码。下表路径以 ZIP 解压目录为准，包内保留原有接入结构。

## 一、<span id="assets">按平台选包</span> <a href="#前言" style="font-size:17px; color:green;"><b>🔼</b></a> <a href="#🔚" style="font-size:17px; color:green;"><b>🔽</b></a>

| 文件 | 解压后入口 | 使用边界 |
| --- | --- | --- |
| `JobsRemoteKits-Web.zip` | 将 `Packages/Web` 与 `Core/Dist/remote.wasm` 一同托管到 `/sdk/`，或直接打开 `Demo/Embedded/index.html` | [浏览器接入](../../代码/项目代码/Packages/Web/README.md)与离线练习 |
| `JobsRemoteKits-Apple.zip` | 从 `Packages/Apple` 引入本地 [Swift Package](../../代码/项目代码/Packages/Apple/README.md)，或[本地 Pod](../../代码/项目代码/Packages/Apple/JobsRemoteKits.podspec)，附同版 XCFramework | iOS 设备 ARM64，iOS 模拟器和 macOS 各含 ARM64 与 x86_64 |
| `JobsRemoteKits-Android-arm64.zip` | 将 `Packages/Android/JobsRemoteKits.aar` 引入 [Android 工程](../../代码/项目代码/Packages/Android/README.md) | arm64-v8a，最低 API 24 |
| `JobsRemoteKits-HarmonyOS-arm64.zip` | 保持 `Core` 与 `Packages` 相对位置，按[原生桥说明](../../代码/项目代码/Packages/HarmonyOS/README.md#build)用本机 SDK 编译共享库 | 含 ARM64 静态库、桥接源码、类型和 CMake 入口。鸿蒙设备加载待验 |
| `JobsRemoteKits-Desktop.zip` | 保持目录结构，以 `Packages/Desktop` 作为 [CMake 子目录](../../代码/项目代码/Packages/Desktop/README.md) | macOS ARM64 和 x86_64、GNU/Linux x86_64、Windows GNU x86_64 |

## 二、<span id="run">本机构建与验收</span> <a href="#前言" style="font-size:17px; color:green;"><b>🔼</b></a> <a href="#🔚" style="font-size:17px; color:green;"><b>🔽</b></a>

在组件根目录执行，输出路径的父目录须存在，末级目录须为新路径。需要 [**Node.js**](https://nodejs.org/) 24、[**Rust**](https://www.rust-lang.org/) 1.95.0、[**LLVM**](https://llvm.org/) 工具、C++17、CMake、zip 和 unzip。按[流水线](../workflows/CI.yml)的目标列表准备 rustup 标准库，所有组另需要 `wasm32-unknown-unknown`。可设 `LLVM_HOME` 指定含 `bin/clang++`、`bin/llvm-ar`、`bin/llvm-nm` 的目录。

```shell
node .github/Distribution/build.mjs portable ./发布包/portable
node .github/Distribution/build.mjs apple ./发布包/apple
```

- `portable` 在 Ubuntu x86_64 执行，也可在已准备完整工具链的 Mac 复验。另需 JDK 21、Android SDK 36、NDK 28.2.13676358 和 Node-API 头文件。使用 `ANDROID_HOME` 与 `ANDROID_NDK_HOME` 指定 SDK 和 NDK。产出桌面、浏览器、Android 和鸿蒙 4 份 ZIP。
- `apple` 仅在有 Xcode 的 Mac 执行，重新组合五份静态库并核验各切片，使用新包运行 Swift 测试。产出 Apple ZIP。
- Windows 从 PowerShell 执行 `node .github/Distribution/build.mjs windows`。需要 Ninja 与 MSYS2 UCRT64 的 GCC、Clang 和 LLVM，设置 `CXX` 指向 g++。只验证此系统从同版源码构建的桌面入口，不新增发布附件。

[构建脚本](./build.mjs)在临时目录仅复制列明的源文件，重新生成库并核验 12 个公开函数。原生与 WebAssembly 分别跑 10 万次完整会话，检查 200 万次允许和撤销后 10 万次拒绝。另验宿主 CMake、终端交互、桌面交叉链接、JNI 导出、Node-API 参数和离线页面。压测覆盖内存授权流程，未测公网媒体吞吐。

## 三、<span id="release">分支检查与版本草稿</span> <a href="#前言" style="font-size:17px; color:green;"><b>🔼</b></a> <a href="#🔚" style="font-size:17px; color:green;"><b>🔽</b></a>

让 [**GitHub Actions**](https://docs.github.com/en/actions) 识别这些入口时，`JobsRemoteKits` 须位于独立仓库根目录。只放在产品仓子目录时，不会自动触发。各组使用组件内部的源文件，外层产品及本地历史构建均不作输入。

1. 普通分支推送、拉取请求和手动运行 [CI](../workflows/CI.yml) 执行三组构建或验证，均无发布写权限。
2. [Release](../workflows/Release.yml) 接收版本标签，手动触发时选择与现有标签指向同一提交的引用。使用 `v0.1.0` 或 `v0.1.0-rc.1` 这类格式。先执行[发布自测](./release.test.mjs)并核对标签，再调用同一套 CI。
3. 仅发布调用上传 `packages-portable` 和 `packages-apple`。全部必需检查成功后，[发布脚本](./release.mjs)按[附件清单](./assets.json)核验 5 份 ZIP，生成 1 份 SHA256SUMS 并创建草稿。已有发行版不覆盖。上传后核对名称、大小和摘要，失败须检查草稿。正式发布由维护者确认。

Mac 本机已从隔离副本重建五份 ZIP，三项 Swift 测试、原生与 WebAssembly 压测、完整性和附件清单核对通过。缺少源文件、编译失败、已有输出目录、附件缺失和损坏均已验证拒绝。GitHub 托管、Windows 和 Linux 原生执行、移动真机与远端发布仍需各自验收。

<a id="🔚" href="#前言" style="font-size:17px; color:green; font-weight:bold;">我是有底线的➤点我回到首页</a>
