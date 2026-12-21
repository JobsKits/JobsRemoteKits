// Build only from the kit's sources. Do not repackage binary snapshots checked into the workspace.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  realpathSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'

const root = join(realpathSync(fileURLToPath(new URL('../../', import.meta.url))), '代码/项目代码')
const [mode, directory, ...extra] = process.argv.slice(2)
assert(['portable', 'apple', 'windows'].includes(mode) && !extra.length, 'Use portable <out>, apple <out> or windows')
assert.equal(mode === 'windows', process.platform === 'win32')
assert.equal(mode === 'windows', !directory)
const output = directory && resolve(directory)
if (output) assert(!existsSync(output), 'Output must be new')
const inventory = JSON.parse(readFileSync(new URL('assets.json', import.meta.url)))
const expected = ['Android-arm64', 'Apple', 'Desktop', 'HarmonyOS-arm64', 'Web']
assert.deepEqual(inventory, expected.map(name => 'JobsRemoteKits-' + name + '.zip'))

const work = mkdtempSync(join(tmpdir(), 'jobsremote-sdk-'))
const header = 'Core/Include/JobsRemoteKits.h'
const library = target => 'Core/Dist/' + target + '/libJobsRemoteKits.a'
const apple = ['aarch64-apple-darwin', 'x86_64-apple-darwin', 'aarch64-apple-ios',
  'aarch64-apple-ios-sim', 'x86_64-apple-ios']
const desktop = [...apple.slice(0, 2), 'x86_64-unknown-linux-gnu', 'x86_64-pc-windows-gnu']
const android = 'aarch64-linux-android'
const harmony = 'aarch64-unknown-linux-ohos'
const wasm = 'Core/Dist/remote.wasm'
const bundles = new Map()

function file(path) {
  const src = join(work, path)
  assert(lstatSync(src).isFile() && lstatSync(src).size > 0, 'Missing or empty ' + path)
  return readFileSync(src)
}
function inputs(folder, names, source = folder) {
  const files = names.map(name => folder + '/' + name)
  for (const path of files) {
    const src = join(root, source, path.slice(folder.length+1))
    assert.equal(realpathSync(src), src, 'Unexpected link ' + path)
    assert(lstatSync(src).isFile() && lstatSync(src).size > 0, 'Invalid source ' + path)
    mkdirSync(dirname(join(work, path)), {recursive:true})
    copyFileSync(src, join(work, path))
  }
  return files
}
function run(tool, args, cwd = work, quiet = false) {
  const data = execFileSync(tool, args, {
    cwd, stdio:['ignore', 'pipe', 'inherit'], encoding:'utf8', timeout:300_000,
  }).replaceAll('\r\n', '\n')
  if (!quiet) process.stdout.write(data)
  return data.trim()
}
const node = (...args) => run(process.execPath, args)
const llvm = name => process.env.LLVM_HOME ? join(process.env.LLVM_HOME,'bin',name) : name

function core() {
  inputs('Core',['Build.mjs','Verify.mjs','Sources/Session.rs','Sources/Mapping.cpp',
    'Tests/Native.cpp','Tests/Wasm.mjs','Include/JobsRemoteKits.h'])
  const info = run('rustc', ['-vV'])
  const host = info.match(/^host: (.+)$/m)[1]
  const system = {darwin:'MacOS',linux:'Ubuntu',win32:'WindowsOS'}[process.platform]
  const targets = mode === 'portable' ? [...desktop,android,harmony] : mode === 'apple' ? apple : [desktop[3]]
  const native = mode === 'windows' ? desktop[3] : host
  assert(targets.includes(native), 'Unsupported host ' + host)
  node('Core/Build.mjs', ...targets, 'wasm32-unknown-unknown')
  const api = [...file(header).toString().matchAll(/\b(jr_[a-z_]+)\(/g)].map(m => m[1]).sort()
  assert.equal(new Set(api).size, 12)
  for (const target of targets) {
    const symbols = run(llvm('llvm-nm'), ['--defined-only','--extern-only','-j',library(target)], work, true)
    assert.deepEqual(symbols.split('\n').map(s => s.replace(/^_/, '')).filter(s => s.startsWith('jr_')).sort(), api)
  }

  const wrapper = inputs('Packages/Desktop', ['CMakeLists.txt','Include/RemoteSession.hpp',
    'Tests/Contract.cpp','Tests/VerifyHost.mjs'])
  wrapper.push(...inputs('Packages/Desktop/Example', ['Demo.cpp'], '../接入示例/Cpp'))
  const hostCheck = JSON.parse(node('Packages/Desktop/Tests/VerifyHost.mjs', system))
  assert.equal(hostCheck.target, native)
  assert.equal(hostCheck.scriptedInputs, 16)
  assert.equal(hostCheck.contract, 0)
  assert.equal(hostCheck.eof, true)
  if (mode === 'windows') {
    run('g++', ['-std=c++17','-O2','-pthread','-ICore/Include','Core/Tests/Native.cpp',library(native),'-o','stress.exe'])
    const result = run(join(work,'stress.exe'), [])
    assert.match(result, /native threads=8 runs=100000 accepted=2000000 blocked=100000 /)
    node('Core/Tests/Wasm.mjs')
    return
  }
  const result = node('Core/Verify.mjs')
  assert.match(result, /native threads=8 runs=100000 accepted=2000000 blocked=100000 /)
  assert.match(result, /"target":"wasm","runs":100000,"accepted":2000000,"blocked":100000/)
  if (mode === 'portable') {
    inputs('Packages/Desktop/Tests',['VerifyTargets.mjs'])
    node('Packages/Desktop/Tests/VerifyTargets.mjs')
    bundles.set('Desktop', [header, ...desktop.map(library), ...wrapper])
  }
  return native
}

async function browser() {
  const web = inputs('Packages/Web',['Desk.mjs','Session.mjs','Peer.mjs','View.css'])
  inputs('Demo',['BuildEmbedded.mjs','Source/Offline.html'], '../接入示例/Web')
  node('Demo/BuildEmbedded.mjs', '../')
  const html = 'Demo/Embedded/index.html'
  assert(file(html).includes(file(wasm).toString('base64')))
  for (const script of web.filter(path => path.endsWith('.mjs'))) node('--check', script)
  const {ScreenSession} = await import(pathToFileURL(join(work,'Packages/Web/Session.mjs')))
  const session = await ScreenSession.open(file(wasm), () => 12)
  assert(session.start() && session.request())
  const event = {grant:session.grant(500), sequence:1, x:0.5, y:0.25}
  assert.deepEqual(session.accept(event, 800, 480), {x:400,y:120})
  assert.equal(session.accept(event, 800, 480), null)
  assert(session.revoke())
  assert.equal(session.accept({...event,sequence:2}, 800, 480), null)
  session.dispose()
  bundles.set('Web', [wasm, ...web, html])
}

function androidPackage() {
  const dir = join(work,'Packages/Android')
  inputs('Packages/Android',['Session.java','Bridge.cpp','Build.mjs','AndroidManifest.xml','proguard.txt'])
  run(process.execPath,['Build.mjs'],dir)
  const aar = 'Packages/Android/JobsRemoteKits.aar'
  const files = run('jar',['tf',aar]).split('\n').filter(name => !name.endsWith('/'))
  assert.deepEqual(files.sort(), ['AndroidManifest.xml','META-INF/MANIFEST.MF','classes.jar',
    'jni/arm64-v8a/libjobsremote_jni.so','proguard.txt'])
  run('jar',['xf',aar,'classes.jar'])
  assert.match(run('jar',['tf','classes.jar']), /^com\/jobskits\/remote\/Session\.class$/m)
  bundles.set('Android-arm64',[aar])
}

function ohos(native) {
  const files = inputs('Packages/HarmonyOS',['Index.d.ts','Bridge.cpp','CMakeLists.txt','Verify.cjs'])
  const include = join(dirname(dirname(realpathSync(process.execPath))), 'include/node')
  const flags = process.platform === 'darwin' ? ['-bundle','-undefined','dynamic_lookup'] : ['-shared']
  run('c++', ['-std=c++17','-fPIC', ...flags,'-ICore/Include','-I'+include,files[1],library(native),'-o','bridge.node'])
  node(files[3],'bridge.node')
  bundles.set('HarmonyOS-arm64',[header,library(harmony),...files])
}

function swiftPackage() {
  assert.equal(process.platform, 'darwin')
  const source = inputs('Packages/Apple',['Package.swift','JobsRemoteKits.podspec','Sources/JobsRemoteKits/RemoteSession.swift',
    'Tests/JobsRemoteKitsTests/RemoteSessionTests.swift'])
  const product = 'Packages/Apple/CJobsRemoteKits.xcframework'
  const headers = join(work,'headers')
  mkdirSync(headers)
  copyFileSync(join(work,header),join(headers,'JobsRemoteKits.h'))
  writeFileSync(join(headers,'module.modulemap'),'module CJobsRemoteKits { header "JobsRemoteKits.h" export * }\n')
  const args = ['-create-xcframework']
  const files = [...source,product+'/Info.plist']
  const slices = [
    ['macos-arm64_x86_64',apple.slice(0,2)],
    ['ios-arm64',apple.slice(2,3)],
    ['ios-arm64_x86_64-simulator',apple.slice(3)],
  ]
  for (const [name,targets] of slices) {
    const dir = join(work,name)
    mkdirSync(dir)
    const lib = join(dir,'libCJobsRemoteKits.a')
    if (targets.length === 1) copyFileSync(join(work,library(targets[0])),lib)
    else run('xcrun',['lipo','-create',...targets.map(library),'-output',lib])
    args.push('-library',lib,'-headers',headers)
    for (const path of ['Headers/JobsRemoteKits.h','Headers/module.modulemap','libCJobsRemoteKits.a']) {
      files.push(product+'/'+name+'/'+path)
    }
  }
  run('xcodebuild',[...args,'-output',join(work,product)])
  for (const [name,targets] of slices) {
    const dir = product+'/'+name
    const archs = run('xcrun',['lipo','-archs',dir+'/libCJobsRemoteKits.a']).split(/\s+/)
    assert.deepEqual(archs.sort(), targets.length === 1 ? ['arm64'] : ['arm64','x86_64'])
    assert(file(header).equals(file(dir+'/Headers/JobsRemoteKits.h')))
  }
  const result = run('swift',['test','--package-path','Packages/Apple','--scratch-path',join(work,'swift-test')])
  assert.match(result, /Executed 3 tests?, with 0 failures/)
  bundles.set('Apple',files)
}

function publishFiles() {
  const names = [...bundles.keys()].map(name => 'JobsRemoteKits-'+name+'.zip')
  assert.deepEqual(names.sort(),inventory.filter(name => (name === 'JobsRemoteKits-Apple.zip') === (mode === 'apple')))
  for (const [name,files] of bundles) {
    for (const path of files) file(path)
    const zip = 'JobsRemoteKits-'+name+'.zip'
    run('zip',['-qX',zip,...files])
    assert.deepEqual(run('unzip',['-Z1',zip],work,true).split('\n').sort(),files.sort())
    run('unzip',['-tq',zip])
    console.log(zip,file(zip).length,'bytes')
  }
  mkdirSync(output)
  for (const name of names) copyFileSync(join(work,name),join(output,name))
}

try {
  const native = core()
  if (mode === 'portable') {
    await browser()
    androidPackage()
    ohos(native)
  } else if (mode === 'apple') {
    swiftPackage()
  }
  if (output) publishFiles()
} finally {
  rmSync(work,{recursive:true,force:true})
}
