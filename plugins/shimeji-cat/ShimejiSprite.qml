import QtQuick

Item {
    id: root

    required property rect playArea
    required property string spriteDir

    readonly property real minX: playArea.x
    readonly property real maxX: playArea.x + playArea.width - 128
    readonly property real minY: playArea.y
    readonly property real floorY: playArea.y + playArea.height - 128
    readonly property real maxY: playArea.y + playArea.height - 128

    // Transparent rows under the feet in each bundled frame, so the visible
    // cat stands on the floor (the bar) instead of floating above it.
    property bool trimFeet: true
    readonly property var feetPadding: ({
        "shime1.png": 2, "shime2.png": 4, "shime3.png": 4, "shime4.png": 2, "shime5.png": 3,
        "shime6.png": 4, "shime7.png": 2, "shime8.png": 4, "shime9.png": 8, "shime10.png": 7,
        "shime11.png": 2, "shime12.png": 4, "shime13.png": 3, "shime14.png": 4, "shime15.png": 1,
        "shime16.png": 1, "shime19.png": 1, "shime22.png": 2, "shime23.png": 8, "shime24.png": 4,
        "shime25.png": 7, "shime30.png": 4, "shime31.png": 1, "shime32.png": 2, "shime33.png": 7,
        "shime34.png": 6, "shime35.png": 6, "shime36.png": 6, "shime37.png": 5, "shime38.png": 3,
        "shime39.png": 2, "shime40.png": 3, "shime41.png": 1, "shime42.png": 1, "shime43.png": 2,
        "shime44.png": 1, "shime46.png": 1
    })

    property real vx: 0
    property real vy: 0
    readonly property real gravity: 2

    property bool onGround: false
    property bool dragging: false
    property point dragOffset
    property real lastX: 0
    property real lastY: 0
    property real dragVx: 0
    property real dragVy: 0
    property int walkTarget: -1

    property string currentAnim: "idle"
    property int frameIndex: 0
    property bool facingRight: true

    function pickIdle() {
        const roll = Math.random();
        if (roll < 0.35)
            currentAnim = "idle";
        else if (roll < 0.55)
            currentAnim = "lookUp";
        else if (roll < 0.75)
            currentAnim = "dangle";
        else
            currentAnim = "sleep";
        frameIndex = 0;
    }

    function walkRandom() {
        const margin = 100;
        walkTarget = minX + margin + Math.random() * Math.max(0, maxX - minX - margin * 2);
        currentAnim = "walk";
        facingRight = walkTarget > root.x;
        frameIndex = 0;
    }

    function animFrame(anim, index) {
        const frames = {
            idle: ["shime1.png"],
            lookUp: ["shime26.png"],
            dangle: ["shime31.png", "shime32.png", "shime31.png", "shime33.png"],
            layDown: ["shime21.png"],
            sleep: ["shime20.png", "shime21.png"],
            walk: ["shime1.png", "shime2.png", "shime1.png", "shime3.png"],
            stand: ["shime1.png"],
            eat: ["shime26.png", "shime15.png", "shime27.png", "shime16.png",
                  "shime28.png", "shime17.png", "shime29.png", "shime11.png"]
        };
        const list = frames[anim];
        return list ? list[index % list.length] : "";
    }

    function tick(dt) {
        if (dragging)
            return;

        const timeScale = dt / 0.030;

        if (!onGround) {
            vy += gravity * timeScale;
            vx *= Math.pow(0.98, timeScale);
        } else if (Math.abs(vx) > 0.1) {
            vx *= Math.pow(0.3, timeScale);
            if (Math.abs(vx) < 0.5)
                vx = 0;
        }

        if (walkTarget >= 0) {
            const dx = walkTarget - root.x;
            if (Math.abs(dx) < 5) {
                walkTarget = -1;
                vx = 0;
                pickIdle();
            } else {
                vx = Math.sign(dx) * 2.5;
                facingRight = vx > 0;
                currentAnim = "walk";
            }
        }

        root.x += vx * timeScale;
        root.y += vy * timeScale;

        if (root.x < minX) {
            root.x = minX;
            vx = Math.abs(vx) * 0.9;
        } else if (root.x > maxX) {
            root.x = maxX;
            vx = -Math.abs(vx) * 0.9;
        }

        if (root.y > floorY) {
            root.y = floorY;
            vy = -vy * 0.6;
            if (Math.abs(vy) < 2) {
                vy = 0;
                onGround = true;
                vx = 0;
                if (currentAnim === "walk")
                    currentAnim = "idle";
                if (walkTarget < 0 && Math.random() < 0.1 * timeScale)
                    walkRandom();
            } else {
                onGround = false;
            }
        } else if (root.y < minY) {
            root.y = minY;
            vy = Math.abs(vy) * 0.6;
        }
    }

    x: 0
    y: floorY
    width: 128
    height: 128

    Component.onCompleted: {
        const margin = 50;
        x = minX + margin + Math.random() * Math.max(0, maxX - minX - margin * 2);
        y = floorY;
        onGround = true;
        vx = 0;
        vy = 0;
        pickIdle();
    }

    onDraggingChanged: {
        if (!dragging) {
            vx = dragVx * 2;
            vy = dragVy * 2;
            if (Math.abs(vx) < 1)
                vx = 0;
            if (Math.abs(vy) < 1)
                vy = 0;
            onGround = false;
            pickIdle();
        }
    }

    MouseArea {
        id: grabArea
        x: 0
        y: 0
        width: 128
        height: 128
        hoverEnabled: false
        preventStealing: true
        cursorShape: dragging ? Qt.ClosedHandCursor : Qt.OpenHandCursor
        acceptedButtons: Qt.LeftButton

        onPressed: mouse => {
            dragging = true;
            currentAnim = "idle";
            walkTarget = -1;
            dragOffset = Qt.point(mouse.x, mouse.y);
            lastX = root.x;
            lastY = root.y;
            dragVx = 0;
            dragVy = 0;
            vx = 0;
            vy = 0;
        }

        onPositionChanged: mouse => {
            if (dragging) {
                const newX = Math.max(minX, Math.min(maxX, root.x + mouse.x - dragOffset.x));
                const newY = Math.max(minY, Math.min(maxY, root.y + mouse.y - dragOffset.y));
                dragVx = newX - lastX;
                dragVy = newY - lastY;
                lastX = newX;
                lastY = newY;
                root.x = newX;
                root.y = newY;
            }
        }

        onReleased: dragging = false
    }

    Image {
        id: spriteImage
        readonly property string frame: root.animFrame(currentAnim, frameIndex) ?? ""
        readonly property int feetOffset: root.trimFeet ? (root.feetPadding[frame] ?? 0) : 0
        x: 0
        y: feetOffset
        width: parent.width
        height: parent.height
        source: frame ? spriteDir + frame : ""
        sourceSize.width: 128
        sourceSize.height: 128
        fillMode: Image.PreserveAspectFit
        mirror: facingRight
    }

    FrameAnimation {
        id: physicsLoop
        running: true
        onTriggered: tick(frameTime)
    }

    Timer {
        id: animTimer
        interval: 200
        repeat: true
        running: true
        onTriggered: {
            if (!dragging)
                frameIndex++;
        }
    }

    Timer {
        interval: 3000 + Math.random() * 5000
        repeat: true
        running: true
        triggeredOnStart: true
        onTriggered: {
            if (!dragging && onGround && walkTarget < 0 && currentAnim !== "ground") {
                if (Math.abs(vx) < 0.5) {
                    const roll = Math.random();
                    if (roll < 0.3) {
                        pickIdle();
                    } else if (roll < 0.55) {
                        walkRandom();
                    } else if (roll < 0.75) {
                        currentAnim = "dangle";
                        frameIndex = 0;
                    } else {
                        currentAnim = "layDown";
                        frameIndex = 0;
                    }
                }
            }
        }
    }
}
