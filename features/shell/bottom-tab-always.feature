Feature: Bottom tab bar is always visible
  As a trKip Planner user
  I want the bottom tab bar on every viewport
  So that navigation stays consistent on phone, tablet and desktop

  Background:
    Given the dev server is running

  Scenario Outline: Tab bar renders at the bottom on every viewport
    Given the viewport is <width> pixels wide
    When the user visits "/"
    Then the ".tab-bar" element is visible
    And it is anchored to the bottom edge
    And it spans the full width
    And no "aside.sidebar" is rendered

    Examples:
      | width |
      | 375   |
      | 768   |
      | 1440  |

  Scenario: The parchment texture is painted on body
    When the user visits "/"
    Then the computed "background-image" on the "<body>" element is non-empty
    And the "trips-view" root element does not set a solid "background-color"
