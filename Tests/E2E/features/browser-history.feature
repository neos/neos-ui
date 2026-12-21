Feature: Navigate through the browser history

    Every document that is opened is added to the browser history, so that the user can
    navigate back to the documents that were opened before.

    Background:
        Given A user with username "admin", password "password" and role "Neos.Neos:Administrator" exists
        And I log in with username "admin" and password "password"

    Scenario: Going back in the browser history opens the previously opened document
        When I navigate to the "Home" page
        And I navigate to the "Tree search" page
        And I go back in the browser history
        Then the "Home" page should be displayed

    Scenario: Going forward in the browser history opens the document again
        When I navigate to the "Home" page
        And I navigate to the "Tree search" page
        And I go back in the browser history
        And I go forward in the browser history
        Then the "Tree search" page should be displayed
