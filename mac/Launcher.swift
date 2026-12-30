import Foundation
import AppKit

private let manager = FileManager.default
private let base = URL(string: "http://127.0.0.1:5361/")!
private let home = manager.homeDirectoryForCurrentUser
private func executable() -> String? {
    let candidates = [
        home.appendingPathComponent(".nodebrew/current/bin/node").path,
        "/opt/homebrew/bin/node", "/usr/local/bin/node",
        home.appendingPathComponent(".volta/bin/node").path,
    ]
    return candidates.first(where: { manager.isExecutableFile(atPath:$0) })
}
private func projectURL() -> URL? {
    let parent = Bundle.main.bundleURL.deletingLastPathComponent()
    var candidates = [parent.appendingPathComponent("research-os"), parent]
    if let selected = UserDefaults.standard.url(forKey:"workspace") { candidates.append(selected) }
    return candidates.first { root in
        manager.fileExists(atPath:root.appendingPathComponent("local-server.js").path)
        && manager.fileExists(atPath:root.appendingPathComponent("docs/index.html").path)
    }
}

private struct Topic: Decodable {
    let id: String
    let title: String
    let group: String?
}
private struct TopicIndex: Decodable {
    let folders: [Topic]
}
private func readTopics(_ file: URL) -> [Topic] {
    guard file.resolvingSymlinksInPath().path == file.standardizedFileURL.path,
          let info = try? file.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey]),
          info.isRegularFile == true, let size = info.fileSize, size < 12_000_000,
          let data = try? Data(contentsOf: file),
          let index = try? JSONDecoder().decode(TopicIndex.self, from: data) else { return [] }
    return index.folders.prefix(200).filter {
        !$0.title.isEmpty && $0.id.range(of: "^[a-zA-Z0-9_-]{1,100}$", options: .regularExpression) != nil
    }
}

final class LibraryLauncher: NSObject, NSApplicationDelegate {
    private var server: Process?
    private var serverPipe: Pipe?
    private var button: NSStatusItem?
    private var stopped = false
    private let progress = NSMenuItem(title:"Research OS を準備中…",action:nil,keyEquivalent:"")
    private var topicItem: NSMenuItem?
    private var checking = false
    private var pendingRoute: String?
    private var project: URL?
    private var launchCount = 0

    private func menuItem(_ title:String,_ action:Selector,_ key:String = "") -> NSMenuItem {
        let item = NSMenuItem(title:title,action:action,keyEquivalent:key)
        item.target=self
        return item
    }
    private func addResearchMenu(to menu:NSMenu,root:URL) {
        let parent=root.deletingLastPathComponent()
        let library=parent.appendingPathComponent("研究フォルダ",isDirectory:true)
        let backup=library.appendingPathComponent("00 研究一覧.html")
        if manager.fileExists(atPath:library.path),library.resolvingSymlinksInPath().path==library.standardizedFileURL.path {
            let open=menuItem("Finderで研究フォルダを開く",#selector(openLocal(_:)),"f")
            open.representedObject=library
            menu.addItem(open)
            if manager.fileExists(atPath:backup.path) {
                let search=menuItem("保存した資料を検索",#selector(openLocal(_:)))
                search.representedObject=backup
                menu.addItem(search)
            }
        }
        let item=NSMenuItem(title:"テーマから開く",action:nil,keyEquivalent:"")
        item.isHidden=true
        topicItem=item
        menu.addItem(item)
    }
    // Opening a file in Documents can wait for macOS consent or iCloud.
    // This optional index must never delay the menu or the local service.
    private func loadTopics(){
        guard let root=project, let item=topicItem else {return}
        topicItem=nil
        let file=root.deletingLastPathComponent().appendingPathComponent(".research-os-personal/catalog.json")
        DispatchQueue.global(qos:.utility).async {
            let folders=readTopics(file)
            DispatchQueue.main.async {
                if !self.stopped { self.setTopics(folders,on:item) }
            }
        }
    }
    private func setTopics(_ folders:[Topic],on all:NSMenuItem){
        let topics=NSMenu()
        var children:[String:NSMenu]=[:]
        for folder in folders {
            let group=folder.group ?? "未分類"
            if children[group]==nil {
                let item=NSMenuItem(title:group,action:nil,keyEquivalent:"")
                let child=NSMenu()
                children[group]=child
                item.submenu=child
                topics.addItem(item)
            }
            let item=menuItem(String(folder.title.prefix(52)),#selector(openTopic(_:)))
            item.representedObject=folder.id
            children[group]?.addItem(item)
        }
        if topics.numberOfItems>0 {
            all.submenu=topics
            all.isHidden=false
        }
    }
    private func makeMenu() {
        let status=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        status.button?.image=NSImage(systemSymbolName:"folder",accessibilityDescription:"Research OS")
        status.button?.imagePosition = .imageLeading
        status.button?.title=" 研究"
        status.button?.toolTip="Research OS"
        let menu=NSMenu()
        menu.addItem(progress)
        menu.addItem(menuItem("今日の研究を開く",#selector(openDesk),"o"))
        menu.addItem(menuItem("作業机を開く",#selector(openWriting),"w"))
        menu.addItem(menuItem("研究の予定",#selector(openPlanner),"d"))
        menu.addItem(menuItem("進捗報告をまとめる",#selector(openReport),"r"))
        menu.addItem(menuItem("メモを残す",#selector(openNote),"n"))
        menu.addItem(.separator())
        if let root=project {
            let settings=root.deletingLastPathComponent().appendingPathComponent(".research-os-personal/connections.json")
            if manager.fileExists(atPath:settings.path),settings.resolvingSymlinksInPath().path==settings.standardizedFileURL.path {
                menu.addItem(menuItem("研究の更新",#selector(openChanges),"u"))
                menu.addItem(menuItem("共著の予定・資料",#selector(openCollaborations),"k"))
            }
        }
        menu.addItem(menuItem("研究フォルダを開く",#selector(openLibrary)))
        if let root=project {
            addResearchMenu(to:menu,root:root)
            let apps=[
                ("paper-radar","Paper Radar"),("pp-checker-replay","PP-Checker Replay"),
                ("presentation-coach","Presentation Coach"),("paper-checker","Paper Checker"),
                ("project-dock","Project Dock")
            ]
            let local=apps.filter { manager.fileExists(atPath:root.deletingLastPathComponent().appendingPathComponent($0.0+"/docs/index.html").path) }
            let tools=NSMenu()
            for (slug,name) in local {
                let entry=menuItem(name,#selector(openTool(_:)))
                entry.representedObject=slug
                tools.addItem(entry)
            }
            if tools.numberOfItems>0 {
                let item=NSMenuItem(title:"研究ツールを個別に開く",action:nil,keyEquivalent:"")
                item.submenu=tools
                menu.addItem(item)
            }
        }
        menu.addItem(.separator())
        menu.addItem(menuItem("取り込み設定",#selector(openSources)))
        menu.addItem(menuItem("Research OSを終了",#selector(quitApp),"q"))
        status.menu=menu
        button=status
    }
    private func error(_ info:String){
        guard !stopped else { return }
        stopped=true
        let alert=NSAlert()
        alert.messageText="Research OS を開けません"
        alert.informativeText=info
        alert.alertStyle = .warning
        NSApp.activate(ignoringOtherApps:true)
        alert.runModal()
        NSApp.terminate(nil)
    }
    func applicationDidFinishLaunching(_ notification: Notification){
        project=projectURL()
        if project==nil {
            let picker=NSOpenPanel()
            picker.title="Research OS の場所"
            picker.message="local-server.js がある research-os フォルダを選択してください。"
            picker.canChooseFiles=false
            picker.canChooseDirectories=true
            picker.allowsMultipleSelection=false
            NSApp.activate(ignoringOtherApps:true)
            guard picker.runModal()==NSApplication.ModalResponse.OK,let url=picker.url else {quitApp();return}
            UserDefaults.standard.set(url,forKey:"workspace")
            project=projectURL()
        }
        guard let root=project else {error("research-os フォルダと docs を確認してください。");return}
        UserDefaults.standard.set(root,forKey:"workspace")
        makeMenu()
        connect(CommandLine.arguments.contains("--quiet") ? nil : "/")
    }
    private func connect(_ route:String?) {
        guard !stopped else {return}
        pendingRoute=route
        if checking {return}
        checking=true
        launchCount=0
        verify()
    }
    private func start(){
        guard let root=project,let node=executable() else {error("Node.js 22.13 以降が必要です。");return}
        let child=Process()
        child.currentDirectoryURL=root
        child.executableURL=URL(fileURLWithPath:node)
        child.arguments=["local-server.js", "--menu-bar"]
        var environment=ProcessInfo.processInfo.environment
        environment["PATH"]=URL(fileURLWithPath:node).deletingLastPathComponent().path+":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
        child.environment=environment
        // A pipe also closes if the app exits before applicationWillTerminate.
        let input=Pipe()
        child.standardInput=input
        child.standardOutput=FileHandle.nullDevice
        child.standardError=FileHandle.nullDevice
        do {
            try child.run()
            server=child
            serverPipe=input
            verify()
        } catch {
            self.error("サーバーを起動できませんでした。Node.js とプロジェクトの場所を確認してください。")
        }
    }
    private func verify(){
        guard !stopped else { return }
        let config=URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest=1.5
        config.httpCookieStorage=nil
        let session=URLSession(configuration:config)
        let check=base.appendingPathComponent("health")
        session.dataTask(with:check){data,response,_ in
            let json=data.flatMap{try? JSONSerialization.jsonObject(with:$0)} as? [String:Any]
            let isReady=response?.url==check && (response as? HTTPURLResponse)?.statusCode==200
                && (json?["app"] as? String)=="research-os"
            DispatchQueue.main.async{
                guard !self.stopped else {return}
                if isReady {
                    self.checking=false
                    self.progress.isHidden=true
                    self.loadTopics()
                    if let route=self.pendingRoute, let url=URL(string:route,relativeTo:base) {
                        self.pendingRoute=nil
                        NSWorkspace.shared.open(url.absoluteURL)
                    }
                    return
                }
                self.launchCount+=1
                self.progress.isHidden=false
                if self.launchCount==1 && self.server?.isRunning != true {
                    self.progress.title="Research OS を準備中…"
                    self.start()
                    return
                }
                if self.launchCount>=12 {
                    if self.server?.isRunning != true {
                        self.progress.title="起動に失敗しました。メニューから再試行できます"
                        self.checking=false
                        self.pendingRoute=nil
                        return
                    }
                    self.progress.title="起動中です。書類へのアクセス確認があればご確認ください"
                }
                let delay=self.launchCount<12 ? 0.18 : 2.0
                DispatchQueue.main.asyncAfter(deadline:.now()+delay){self.verify()}
            }
        }.resume()
        session.finishTasksAndInvalidate()
    }
    private func show(_ route:String){
        connect(route)
    }
    @objc func openLocal(_ item:NSMenuItem){
        if let url=item.representedObject as? URL,url.isFileURL,url.resolvingSymlinksInPath().path==url.standardizedFileURL.path {
            NSWorkspace.shared.open(url)
        }
    }
    @objc func openTopic(_ item:NSMenuItem){
        if let id=item.representedObject as? String { show("/#project="+id) }
    }
    @objc func openDesk(){show("/")}
    @objc func openWriting(){show("/#work")}
    @objc func openPlanner(){show("/#calendar")}
    @objc func openReport(){show("/#report")}
    @objc func openChanges(){show("/#updates")}
    @objc func openCollaborations(){show("/#updates=coauthor")}
    @objc func openNote(){show("/#memo")}
    @objc func openLibrary(){show("/#folders")}
    @objc func openSources(){show("/#sources")}
    @objc func openTool(_ sender:NSMenuItem){
        if let slug=sender.representedObject as? String {show("/"+slug+"/")}
    }
    @objc func quitApp(){stopped=true;NSApp.terminate(nil)}
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        openDesk()
        return true
    }
    func applicationWillTerminate(_ notification: Notification){
        stopped=true
        try? serverPipe?.fileHandleForWriting.close()
    }
}
if CommandLine.arguments.contains("--check"){
    print("Research OS | node",executable() != nil,"| workspace",projectURL() != nil)
    exit(executable() != nil && projectURL() != nil ? 0 : 1)
}
if CommandLine.arguments.contains("--check-topics"), let root=projectURL() {
    let file=root.deletingLastPathComponent().appendingPathComponent(".research-os-personal/catalog.json")
    let rows=readTopics(file)
    print("Folders:", rows.count, "Groups:", Set(rows.map { $0.group ?? "未分類" }).count)
    exit(0)
}
let app=NSApplication.shared
let delegate=LibraryLauncher()
app.setActivationPolicy(.accessory)
app.delegate=delegate
app.run()
