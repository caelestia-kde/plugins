pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Particles

Item {
    id: root

    property int count: 120
    property real speed: 124
    property real wind: 27
    property color tint: "white"
    property bool active: true

    ParticleSystem {
        id: particles

        running: root.active && root.width > 0 && root.height > 0
    }

    Repeater {
        model: 3

        Emitter {
            id: emitter

            required property int index

            readonly property int layerCount: Math.floor(root.count / 3) + (index < root.count % 3 ? 1 : 0)
            readonly property real layerSpeed: root.speed * (0.75 + index * 0.25)
            readonly property int lifetime: Math.max(1000, Math.round((root.height + 20) / layerSpeed * 1000))

            system: particles
            width: root.width
            y: -10
            emitRate: layerCount * 1000 / lifetime
            lifeSpan: lifetime
            startTime: lifetime
            maximumEmitted: layerCount + 1
            size: 5
            sizeVariation: 2
            velocity: PointDirection {
                y: emitter.layerSpeed
                xVariation: root.wind
            }
        }
    }

    Wander {
        system: particles
        anchors.fill: parent
        xVariance: 8
        yVariance: 0
        pace: 8
        affectedParameter: Wander.Position
    }

    ImageParticle {
        system: particles
        source: "flake.svg"
        color: root.tint
        alpha: 0.65
        alphaVariation: 0.25
        entryEffect: ImageParticle.None
    }
}
