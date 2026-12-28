Feature: The normal build keeps the privacy promise
  Scenario: A test cannot turn on traces in the normal app
    Given the dev server is running
    When the user visits "/"
    Then the normal build contains no trace exporter
