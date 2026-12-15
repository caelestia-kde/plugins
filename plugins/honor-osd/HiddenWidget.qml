import QtQuick

// The widget itself is never placed in the bar; declaring it is what makes the
// shell register a native popout for this plugin.
Item {
    implicitWidth: 0
    implicitHeight: 0
}
