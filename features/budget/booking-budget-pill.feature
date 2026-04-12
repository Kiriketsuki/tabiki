Feature: Epic 5 — Budget & Money
  As a trip planner
  I want to budget my trip in any currency and see bookings roll up against categories
  So that I can plan within my means and spot over-budget categories before I travel

  Background:
    Given the trip "Japan Spring 2026" with home currency "SGD" exists
    And the app default home currency is "SGD"
    And the exchange rate cache contains "SGD→JPY = 110" fetched today

  Rule: Inline booking budget pill

    Scenario: Tap the pill to expand
      Given a booking with a budget pill is visible
      When I tap the pill
      Then the card expands to show a category progress bar and "remaining <amount>" detail

    Scenario: Pill turns red when over budget
      Given a hotels category allocation of "1000" SGD
      And confirmed hotel bookings totalling "1200" SGD
      Then every hotel booking card shows a red "200 over hotels budget" pill
