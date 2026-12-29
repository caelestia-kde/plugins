pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Layouts
import Caelestia
import Caelestia.Config
import qs.components
import qs.components.controls
import "Model.js" as Model

// Read-only setup diagnostics view. It shows only fixed check text built by
// Model.js; never raw CLI output, OTP values, account names or paths.
Item {
    id: root

    property var result: null
    property bool running: false
    property string copyStatus: ""

    signal runAgain()
    signal copyReport()
    signal backRequested()

    readonly property var checks: result && result.checks ? result.checks : []
    readonly property var summary: result && result.summary ? result.summary : null
    // White or black, chosen from the popout surface brightness so text stays readable.
    readonly property color textColor: Model.contrastTextColor(Colours.tPalette.m3surface)

    implicitHeight: diagColumn.implicitHeight

    function statusIcon(status) {
        if (status === "passed") return "check_circle";
        if (status === "warning") return "warning";
        if (status === "failed") return "error";
        return "radio_button_unchecked";
    }

    ColumnLayout {
        id: diagColumn
        width: root.width
        spacing: Tokens.spacing.normal

        RowLayout {
            Layout.fillWidth: true
            spacing: Tokens.spacing.medium

            MaterialIcon {
                text: "fact_check"
                color: root.textColor
            }

            StyledText {
                Layout.fillWidth: true
                text: qsTr("Setup Diagnostics")
                color: root.textColor
                font: Tokens.font.title.small
            }

            StyledText {
                visible: root.running
                text: qsTr("Running…")
                color: root.textColor
                font: Tokens.font.label.small
            }
        }

        StyledText {
            Layout.fillWidth: true
            text: qsTr("Read-only checks. No codes or account details are shown.")
            color: root.textColor
            font: Tokens.font.label.small
            wrapMode: Text.WordWrap
        }

        StyledRect {
            Layout.fillWidth: true
            visible: root.summary !== null
            implicitHeight: summaryColumn.implicitHeight + Tokens.padding.medium * 2
            radius: Tokens.rounding.large
            color: Colours.palette.m3surfaceContainerHigh

            ColumnLayout {
                id: summaryColumn
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.margins: Tokens.padding.medium
                spacing: Tokens.spacing.extraSmall

                StyledText {
                    Layout.fillWidth: true
                    text: root.summary ? root.summary.overallText : ""
                    color: root.textColor
                    font: Tokens.font.title.small
                    wrapMode: Text.WordWrap
                }

                StyledText {
                    Layout.fillWidth: true
                    text: root.summary
                        ? qsTr("%1 passed · %2 warning(s) · %3 failed · %4 not tested")
                            .arg(root.summary.passed).arg(root.summary.warning).arg(root.summary.failed).arg(root.summary.notTested)
                        : ""
                    color: root.textColor
                    font: Tokens.font.label.small
                    wrapMode: Text.WordWrap
                }
            }
        }

        StyledText {
            Layout.fillWidth: true
            visible: root.running && root.result === null
            text: qsTr("Running read-only checks. This can take a few seconds.")
            color: root.textColor
            font: Tokens.font.label.small
            wrapMode: Text.WordWrap
        }

        Flickable {
            id: checkFlick
            Layout.fillWidth: true
            Layout.preferredHeight: Math.min(checkColumn.implicitHeight, 300)
            visible: root.checks.length > 0
            contentWidth: width
            contentHeight: checkColumn.implicitHeight
            clip: true
            boundsBehavior: Flickable.StopAtBounds

            ColumnLayout {
                id: checkColumn
                width: checkFlick.width
                spacing: Tokens.spacing.medium

                Repeater {
                    model: root.checks

                    delegate: ColumnLayout {
                        id: checkRow
                        required property var modelData
                        required property int index

                        Layout.fillWidth: true
                        spacing: Tokens.spacing.extraSmall

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: Tokens.spacing.small

                            MaterialIcon {
                                text: root.statusIcon(checkRow.modelData.status)
                                color: root.textColor
                            }

                            StyledText {
                                Layout.fillWidth: true
                                text: String(checkRow.modelData.name || "")
                                color: root.textColor
                                font: Tokens.font.label.small
                                wrapMode: Text.WordWrap
                            }

                            StyledText {
                                text: Model.statusLabel(checkRow.modelData.status)
                                color: root.textColor
                                font: Tokens.font.label.small
                            }
                        }

                        StyledText {
                            Layout.fillWidth: true
                            visible: text.length > 0
                            text: String(checkRow.modelData.explanation || "")
                            color: root.textColor
                            font: Tokens.font.label.small
                            wrapMode: Text.WordWrap
                        }

                        StyledText {
                            Layout.fillWidth: true
                            visible: text.length > 0
                            text: checkRow.modelData.fix ? qsTr("Fix: ") + String(checkRow.modelData.fix) : ""
                            color: root.textColor
                            font: Tokens.font.label.small
                            wrapMode: Text.WordWrap
                        }
                    }
                }
            }
        }

        StyledText {
            Layout.fillWidth: true
            visible: root.copyStatus.length > 0
            text: root.copyStatus
            color: root.textColor
            font: Tokens.font.label.small
            wrapMode: Text.WordWrap
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: Tokens.spacing.small

            TextButton {
                Layout.fillWidth: true
                enabled: root.result !== null && !root.running
                text: qsTr("Copy Report")
                onClicked: root.copyReport()
            }

            TextButton {
                Layout.fillWidth: true
                enabled: !root.running
                text: qsTr("Run Diagnostics Again")
                onClicked: root.runAgain()
            }
        }

        TextButton {
            Layout.fillWidth: true
            text: qsTr("Back to Accounts")
            onClicked: root.backRequested()
        }
    }
}
