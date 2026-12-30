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

final class LibraryLauncher: NSObject, NSApplicationDelegate {
    private var server: Process?
    private var serverPipe: Pipe?
    private var button: NSStatusItem?
    private var stopped = false
    private var ready = false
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
        let file=parent.appendingPathComponent(".research-os-personal/catalog.json")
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
        guard file.resolvingSymlinksInPath().path==file.standardizedFileURL.path,
              let info=try? file.resourceValues(forKeys:[.fileSizeKey]),let size=info.fileSize,size<12_000_000,
              let data=try? Data(contentsOf:file),
              let index=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
              let folders=index["folders"] as? [[String:Any]],!folders.isEmpty else {return}
        let all=NSMenuItem(title:"テーマから開く",action:nil,keyEquivalent:"")
        let topics=NSMenu()
        var children:[String:NSMenu]=[:]
        for folder in folders.prefix(200) {
            guard let id=folder["id"] as? String,let title=folder["title"] as? String,
                  !title.isEmpty,id.range(of:"^[a-zA-Z0-9_-]{1,100}$",options:.regularExpression) != nil else {continue}
            let group=(folder["group"] as? String) ?? "未分類"
            if children[group]==nil {
                let item=NSMenuItem(title:group,action:nil,keyEquivalent:"")
                let child=NSMenu()
                children[group]=child
                item.submenu=child
                topics.addItem(item)
            }
            let item=menuItem(String(title.prefix(52)),#selector(openTopic(_:)))
            item.representedObject=id
            children[group]?.addItem(item)
        }
        if topics.numberOfItems>0 {
            all.submenu=topics
            menu.addItem(all)
        }
    }
    private func makeMenu() {
        let status=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        status.button?.image=NSImage(systemSymbolName:"folder",accessibilityDescription:"Research OS")
        status.button?.imagePosition = .imageLeading
        status.button?.title=" 研究"
        status.button?.toolTip="Research OS"
        let menu=NSMenu()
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
        start()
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
            launchCount=0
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
            let isReady=response?.url==check && (json?["app"] as? String)=="research-os"
            DispatchQueue.main.async{
                if isReady {
                    self.ready = true
                    if !CommandLine.arguments.contains("--quiet") { self.openDesk() }
                    return
                }
                self.launchCount+=1
                if self.launchCount>=24 {self.error("ポート5361と research-os フォルダを確認してください。");return}
                DispatchQueue.main.asyncAfter(deadline:.now()+0.18){self.verify()}
            }
        }.resume()
        session.finishTasksAndInvalidate()
    }
    private func show(_ route:String){
        guard ready,!stopped,let url=URL(string:route,relativeTo:base) else {return}
        NSWorkspace.shared.open(url.absoluteURL)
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
let app=NSApplication.shared
let delegate=LibraryLauncher()
app.setActivationPolicy(.accessory)
app.delegate=delegate
app.run()
