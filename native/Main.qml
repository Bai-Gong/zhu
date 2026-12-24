import QtQuick
import QtQuick.Controls
import QtQuick.Dialogs
import QtQuick.Layouts
import Baigong.Fang
import Baigong.Zhu

Workspace {
    id: root
    title: backend.data.name + "  —  百工·筑"
    openFilters: ["筑工程 (*.zhu)"]
    onFilesChosen: files => { if (files.length) backend.load(files[0]) }
    property bool checkMode: false
    property real zoom: 0
    property string notice: ""
    readonly property real pageWidth: (backend.data.paper === "A4" ? 210 : 148) * 96 / 25.4
    readonly property real scale: zoom || Math.max(.05, Math.min((desk.width-48) / pageWidth, (desk.height-48) * backend.ratio / pageWidth))
    statusText: notice || (backend.data.paper + "    " + backend.pages + " 页     正文 " + backend.data.body.length + " 字符     " + backend.lines + " 行")
    detailText: backend.problems.length ? "印前检查  ·  " + backend.problems.length + " 个问题" : "印前检查通过"
    function changeZoom(value) { zoom=Math.min(2, Math.max(.25,value)) }
    function save(pdf) {
        saveFile.pdf = pdf
        saveFile.open()
    }
    FileDialog {
        id: saveFile
        property bool pdf: false
        title: pdf ? "导出印刷校样" : "保存筑工程"
        fileMode: FileDialog.SaveFile
        nameFilters: pdf ? ["PDF 文档 (*.pdf)"] : ["筑工程 (*.zhu)"]
        defaultSuffix: pdf ? "pdf" : "zhu"
        onAccepted: backend.save(selectedFile,pdf)
    }
    Timer { id: timer; interval: 4000; onTriggered: root.notice = "" }
    Connections {
        target: backend
        function onFailed(message) { root.report(message) }
        function onSaved(name) { root.notice = "已保存  " + name; timer.restart() }
        function onMoved() { pages.positionViewAtIndex(backend.page, ListView.Contain) }
    }
    Action { id: fresh; text: "新建"; shortcut: StandardKey.New; onTriggered: backend.reset(false) }
    Action { id: open; text: "打开"; shortcut: StandardKey.Open; onTriggered: root.chooseFiles() }
    Action { id: saveProject; text: "另存工程"; shortcut: StandardKey.Save; onTriggered: root.save(false) }
    Action { id: exportPdf; text: "导出 PDF"; shortcut: "Ctrl+Shift+E"; enabled: !backend.problems.length; onTriggered: root.save(true) }
    menuBar: MenuBar {
        Menu {
            title: "文件"
            MenuItem { action: fresh }
            MenuItem { action: open }
            MenuItem { action: saveProject }
            MenuItem { action: exportPdf }
            MenuItem { text: "载入示例"; onTriggered: backend.reset(true) }
        }
        Menu {
            title: "编辑"
            MenuItem { action: Action { text: "撤销"; shortcut: StandardKey.Undo; enabled: backend.canUndo; onTriggered: backend.history(false) } }
            MenuItem { action: Action { text: "重做"; shortcut: StandardKey.Redo; enabled: backend.canRedo; onTriggered: backend.history(true) } }
        }
        Menu {
            title: "显示"
            MenuItem { text: "适合窗口"; onTriggered: root.zoom = 0 }
            MenuItem { text: "印前检查"; onTriggered: root.checkMode=true }
        }
    }
    header: Strip {
        Command { text: "新建"; onClicked: fresh.trigger() }
        Command { text: "打开"; onClicked: open.trigger() }
        Command { text: "另存工程"; onClicked: saveProject.trigger() }
        ToolSeparator {}
        Command { text: "撤销"; enabled: backend.canUndo; onClicked: backend.history(false) }
        Command { text: "重做"; enabled: backend.canRedo; onClicked: backend.history(true) }
        Item { Layout.fillWidth: true }
        Command { text: "−"; hint: "缩小"; onClicked: root.changeZoom(root.scale/1.2) }
        Field {
            Layout.preferredWidth: 64
            horizontalAlignment: Text.AlignHCenter
            Accessible.name: "校样缩放百分比"
            text: Math.round(root.scale*100)+"%"
            onAccepted: {
                const v=Number(text.replace(/%$/, ""))
                if (v>0) root.changeZoom(v/100)
                desk.forceActiveFocus()
            }
        }
        Command { text: "+"; hint: "放大"; onClicked: root.changeZoom(root.scale*1.2) }
        Command { text: "适合"; checked: root.zoom===0; onClicked: root.zoom=0 }
        Item { Layout.fillWidth: true }
        Command { text: "网格"; checked: backend.data.showGrid; onClicked: backend.set("showGrid",!checked) }
        Command { text: "印前检查"; checked: root.checkMode; onClicked: root.checkMode=!root.checkMode }
        Command { text: "导出 PDF"; primary: true; enabled: exportPdf.enabled; onClicked: exportPdf.trigger() }
    }
    component PropertyField: Field {
        required property string key
        Layout.fillWidth: true
        maximumLength: key === "name" ? 64 : 200
        text: backend.data[key]
        onTextEdited: backend.set(key,text)
    }
    component NumberRow: RowLayout {
        required property string caption
        required property string key
        required property int low
        required property int high
        property int divisor: 1
        property int step: 1
        Layout.fillWidth: true
        Label { text: parent.caption; Layout.fillWidth: true }
        SpinBox {
            Layout.preferredWidth: 146
            editable: true
            value: Math.round(backend.data[parent.key]*parent.divisor)
            from: parent.low; to: parent.high; stepSize: parent.step
            validator: DoubleValidator { bottom: 0; top: 100; decimals: 2 }
            textFromValue: function(value,locale) { return Number(value/parent.divisor).toLocaleString(locale,'f',parent.divisor>1?2:0) }
            valueFromText: function(text,locale) { return Math.round(Number.fromLocaleString(locale,text)*parent.divisor) }
            onValueModified: backend.set(parent.key,value/parent.divisor)
        }
    }
    component Option: CheckBox {
        required property string key
        checked: backend.data[key]
        onToggled: backend.set(key,checked)
    }
    RowLayout {
        anchors.fill: parent
        spacing: 0
        ColumnLayout {
            Layout.fillHeight: true
            Layout.fillWidth: true
            spacing: 0
            Item {
                Layout.fillHeight: true; Layout.fillWidth: true
                Flickable {
                    id: desk
                    anchors.fill: parent; anchors.topMargin: 17; anchors.leftMargin: 17
                    contentWidth: Math.max(width,paper.width+48)
                    contentHeight: Math.max(height,paper.height+48)
                    boundsBehavior: Flickable.StopAtBounds
                    clip: true
                    ScrollBar.horizontal: ScrollBar {}
                    ScrollBar.vertical: ScrollBar {}
                    Rectangle {
                        x: paper.x+2; y: paper.y+4
                        width: paper.width; height: paper.height
                        color: "#21142f32"
                    }
                    Proof {
                        id: paper
                        x: (desk.contentWidth-width)/2
                        y: (desk.contentHeight-height)/2
                        width: root.pageWidth * root.scale
                        height: width/backend.ratio
                        studio: backend
                        page: backend.page
                    }
                }
                component Ruler: Rectangle {
                    id: rule
                    property bool vertical: false
                    readonly property real start: vertical ? paper.y-desk.contentY : paper.x-desk.contentX
                    readonly property real interval: root.scale*96/25.4*5
                    color: Theme.panel
                    clip: true
                    Repeater {
                        model: Math.min(70,Math.floor((rule.vertical ? paper.height : paper.width) / Math.max(1,rule.interval))+1)
                        Item {
                            required property int index
                            x: rule.vertical ? 0 : rule.start+index*rule.interval
                            y: rule.vertical ? rule.start+index*rule.interval : 0
                            width: 17; height: 17
                            Rectangle {
                                anchors.right: rule.vertical ? parent.right : undefined
                                anchors.bottom: !rule.vertical ? parent.bottom : undefined
                                color: Theme.line
                                width: rule.vertical ? (index%4 ? 4 : 9) : 1
                                height: rule.vertical ? 1 : (index%4 ? 4 : 9)
                            }
                            Caption {
                                visible: index%4===0 && rule.interval>6
                                x: rule.vertical ? 0 : 3
                                y: rule.vertical ? 2 : 0
                                text: index*5
                                font.pixelSize: 9
                            }
                        }
                    }
                }
                Ruler { x: 17; height: 17; width: desk.width }
                Ruler { y: 17; vertical: true; width: 17; height: desk.height }
            }
            Strip {
                Layout.fillWidth: true; implicitHeight: 88
                Command { text: "‹"; hint: "上一页"; enabled: backend.page>0; onClicked: backend.jump(backend.page-1) }
                Field {
                    id: pageField
                    Layout.preferredWidth: 50
                    Accessible.name: "校样页码"
                    text: backend.page+1
                    horizontalAlignment: Text.AlignHCenter
                    onAccepted: { backend.jump((parseInt(text)||1)-1); desk.forceActiveFocus() }
                    onActiveFocusChanged: if (!activeFocus) text=Qt.binding(()=>String(backend.page+1))
                }
                Caption { text: "/ " + backend.pages }
                Command { text: "›"; hint: "下一页"; enabled: backend.page+1<backend.pages; onClicked: backend.jump(backend.page+1) }
                ToolSeparator {}
                ListView {
                    id: pages
                    orientation: ListView.Horizontal
                    Layout.fillWidth: true; Layout.fillHeight: true
                    spacing: 12; clip: true
                    model: backend.pages
                    delegate: Rectangle {
                        required property int index
                        y: 7; height: 74; width: 54
                        color: Theme.panel
                        border.color: index===backend.page ? Theme.accent : Theme.line
                        border.width: index===backend.page ? 2 : 1
                        Proof { anchors.centerIn: parent; width: height*backend.ratio; height: 68; studio: backend; page: index }
                        TapHandler { onTapped: backend.jump(index) }
                    }
                }
            }
        }
        Panel {
            Layout.fillHeight: true
            Layout.preferredWidth: 332
            ColumnLayout {
                anchors.fill: parent; anchors.margins: 14
                spacing: 10
                RowLayout {
                    Command { text: "稿件"; checked: !root.checkMode; onClicked: root.checkMode=false }
                    Command { text: "印前检查"; checked: root.checkMode; onClicked: root.checkMode=true }
                }
                Rectangle { Layout.fillWidth: true; color: Theme.line; height: 1 }
                ScrollView {
                    Layout.fillHeight: true; Layout.fillWidth: true
                    contentWidth: availableWidth
                    visible: !root.checkMode
                    clip: true
                    ColumnLayout {
                        width: parent.width - 10
                        spacing: 9
                        Caption { text: "工程名称" }
                        PropertyField { key: "name" }
                        Caption { text: "页眉" }
                        PropertyField { key: "running" }
                        Caption { text: "标题 / 副题" }
                        PropertyField { key: "title" }
                        PropertyField { key: "subtitle" }
                        Caption { text: "正文     " + backend.data.body.length + " / 8000" }
                        ScrollView {
                            Layout.fillWidth: true; Layout.preferredHeight: 168
                            TextArea {
                                id: story
                                wrapMode: TextEdit.Wrap
                                text: backend.data.body
                                selectByMouse: true
                                onTextChanged: {
                                    if (!activeFocus || text===backend.data.body) return
                                    if (text.length>8000) { remove(8000,text.length); return }
                                    backend.set("body",text)
                                }
                                background: Rectangle { color: Theme.raised; radius: 6; border.color: story.activeFocus ? Theme.accent : Theme.line }
                            }
                        }
                        Caption { text: "版面" }
                        RowLayout {
                            Label { text: "纸张"; Layout.fillWidth: true }
                            ComboBox {
                                model: ["A5","A4"]
                                Layout.preferredWidth: 146
                                currentIndex: backend.data.paper==="A4" ? 1 : 0
                                onActivated: backend.set("paper",currentText)
                            }
                        }
                        NumberRow { caption: "字级  pt"; key: "sizePt"; low: 800; high: 2400; step: 50; divisor: 100 }
                        NumberRow { caption: "行距"; key: "leading"; low: 110; high: 250; step: 5; divisor: 100 }
                        NumberRow { caption: "页边距  mm"; key: "marginMm"; low: 8; high: 28 }
                        NumberRow { caption: "网格  mm"; key: "gridMm"; low: 2; high: 15 }
                        Option { key: "autoSpacing"; text: "中英文自动留隙" }
                        Option { key: "emphasizeLatin"; text: "突出英文和数字" }
                        Option { key: "includeRiver"; text: "首页河湾插画" }
                    }
                }
                ColumnLayout {
                    visible: root.checkMode
                    spacing: 14
                    Label { text: backend.problems.length ? "需要调整版面" : "可以导出 PDF"; color: backend.problems.length ? Theme.danger : Theme.accent; font.pixelSize: 18 }
                    Caption { text: "当前页正文     " + backend.localLines + " 行" }
                    Caption { text: "全文     " + backend.pages + " 页    " + backend.lines + " 行" }
                    Caption { text: "纸张     "+backend.data.paper+"   /   页边距 "+backend.data.marginMm+" mm" }
                    Caption { text: "字级     "+backend.data.sizePt+" pt   /   行距 "+backend.data.leading }
                    ListView {
                        Layout.fillWidth: true; Layout.fillHeight: true
                        clip: true
                        model: backend.problems
                        delegate: Label { required property string modelData; color: Theme.danger; text: modelData; height: 26 }
                    }
                }
            }
        }
    }
}
