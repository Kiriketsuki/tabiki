Feature: A friend opens a trip from a chat
  Scenario: The phone has no Tabiki app
    Given the viewport is 375 pixels wide
    When the user visits "/s#sample"
    Then the ".open-link .cover" element is visible
    And no "dialog[open], .tab-bar, .install-prompt" is rendered
