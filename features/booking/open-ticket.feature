Feature: Open a saved ticket
  Scenario: Tabiki has tried twice to prepare a PDF
    Given the Portugal sample has a ticket that Tabiki tried twice to prepare
    When I open that ticket by hand
    Then I can read the first page of the ticket
