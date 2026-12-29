Feature: A report by hand
  A friend can read the whole report before they choose who gets it.

  Scenario: Read a report without a signal
    Given I open Settings and lose the signal
    When I make a report
    Then I can read the report without a note
    When I add my own words to the report
    Then my words come last and disappear when I close the report
