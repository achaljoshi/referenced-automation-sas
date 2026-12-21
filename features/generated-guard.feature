@sas-desktop @recorder
Feature: Generated examples drift guard

  Scenario: [guard#1] committed example artefact 1 is what today's code produces
    Given the recorder check "guard#1" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [guard#2] committed example artefact 2 is what today's code produces
    Given the recorder check "guard#2" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [guard#3] committed example artefact 3 is what today's code produces
    Given the recorder check "guard#3" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [guard#4] committed example artefact 4 is what today's code produces
    Given the recorder check "guard#4" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [guard#5] committed example artefact 5 is what today's code produces
    Given the recorder check "guard#5" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [guard#6] committed example artefact 6 is what today's code produces
    Given the recorder check "guard#6" is known
    When I run the recorder check
    Then the recorder check passes

  Scenario: [guard#7] committed example artefact 7 is what today's code produces
    Given the recorder check "guard#7" is known
    When I run the recorder check
    Then the recorder check passes
