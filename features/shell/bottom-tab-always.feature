Feature: Bottom tab bar is always visible
  As a Tabiki user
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

  Scenario: The current page has a line on plain paper
    When the user visits "/"
    Then the shell uses plain paper and marks the current Trips link with a line
    And the "trips-view" root element does not set a solid "background-color"
