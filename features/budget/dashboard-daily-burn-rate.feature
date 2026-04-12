Feature: Epic 5 — Budget & Money
  As a trip planner
  I want to budget my trip in any currency and see bookings roll up against categories
  So that I can plan within my means and spot over-budget categories before I travel

  Background:
    Given the trip "Japan Spring 2026" with home currency "SGD" exists
    And the app default home currency is "SGD"
    And the exchange rate cache contains "SGD→JPY = 110" fetched today

  Rule: Dashboard and daily burn rate

    Scenario Outline: Daily burn rate computation
      Given a trip with start_date "<start>" and end_date "<end>"
      And allocations of food "<food>", activities "<activities>", misc "<misc>", all in home currency
      When I compute the daily burn rate
      Then the daily burn rate equals "<expected>"

      Examples:
        | start       | end         | food | activities | misc | expected |
        | 2026-07-15  | 2026-07-22  | 560  | 560        | 140  | 160      |
        | 2026-07-15  | 2026-07-15  | 100  | 100        | 50   | 250      |
        | 2026-07-15  | 2026-07-16  | 0    | 0          | 0    | 0        |
