# TaskDashboard

## Product Goal

Build an MVP of a single-board, Kanban-style project management web app.

The product must remain deliberately small in scope. Its priority is a polished, professional, minimal SaaS user experience built around a few reliable features.

## MVP Requirements

- Display exactly one Kanban board.
- Display exactly five columns.
- Allow each column to be renamed inline.
- Do not allow empty or duplicate column names.
- Populate the board with sensible dummy columns and cards on initial load.
- Allow a card to be added to any column.
- Allow an existing card's title and details to be edited.
- Allow a card to be deleted only after the user confirms the action.
- Allow cards to be moved between columns with drag and drop.
- Ensure drag and drop works on mobile touch devices as well as desktop devices.
- Give each card only a title and details field.
- Require the card title and enforce a reasonable length limit. Choose a limit that keeps titles useful and the interface tidy, document it in the code, and apply it consistently.
- Keep card details optional and apply a reasonable length limit.

Do not add archives, search, filtering, authentication, multiple boards, user management, or other features outside this scope.

## Persistence

- Do not persist any data for the MVP.
- Do not use a backend, database, cookies, or browser storage such as `localStorage`.
- All edits reset to the original dummy data when the page is refreshed.
- Structure state and components cleanly enough that a backend can be introduced later, but do not create speculative backend abstractions now.

## User Experience

- Use a minimal SaaS visual style.
- Optimize the primary experience for desktop.
- Keep the app usable on mobile devices, including touch-based drag and drop, without treating a fully mobile-first design as an MVP requirement.
- Make interactions clear, responsive, and accessible.
- Prefer simple, familiar interaction patterns over decorative complexity.
- Do not use emojis anywhere in the product or repository documentation.

## Color Palette

- Accent orange: `#ff6b00` for accent lines and highlights.
- Primary green: `#10b981` for links and key sections.
- Secondary dark green: `#065f46` for primary actions and important controls.
- Deep forest: `#022c22` for main headings.
- Gray: `#6b7280` for supporting text and labels.

Use the palette consistently while maintaining sufficient contrast and a restrained, professional appearance.

## Technical Requirements

- Implement the application as a modern, client-rendered React app.
- Create the React application in the `frontend` subdirectory.
- Use Vite for the React development and build setup.
- Use npm for dependency management.
- Use current stable versions of libraries at implementation time and pin the resolved versions in `package-lock.json`.
- Prefer popular, actively maintained libraries when a library provides clear value.
- Keep dependencies to the minimum needed for the MVP.
- Use idiomatic React patterns current at implementation time.
- Include an appropriate `.gitignore`.

## Implementation Principles

- Keep the implementation simple and easy to understand.
- Never over-engineer.
- Avoid speculative abstractions and unnecessary defensive programming.
- Do not implement features that are not listed in the MVP requirements.
- Keep the README concise and limited to essential setup, commands, and project context.
- Do not create Git commits. Leave all changes uncommitted for review.

## Planning and Verification

Before implementation, write a phased plan with explicit success criteria for each phase. The plan must cover:

1. Project scaffolding and configuration.
2. Core board and card behavior.
3. Visual polish and responsive behavior.
4. Automated testing.
5. Final verification and handoff.

Check off each phase only after its success criteria have been met.

## Testing Requirements

- Test all specified user-visible behavior; no numeric coverage target is required.
- Use Playwright with Chromium for end-to-end and integration testing.
- Cover initial dummy data, card creation, validation, editing, confirmed deletion, canceled deletion, inline column renaming, duplicate-name rejection, drag and drop between columns, and the reset-on-refresh behavior.
- Verify the important layout and interactions at both desktop and representative mobile viewport sizes.
- Add focused unit tests where they provide useful coverage of non-trivial logic.
- Fix every defect discovered during testing before considering the MVP complete.
- Run the relevant lint, test, and production build commands as part of final verification.

## Completion and Handoff

Work is complete only when:

- Every MVP requirement is implemented.
- All automated tests pass in Chromium.
- Linting and the production build pass.
- The app has been manually checked at desktop and mobile viewport sizes.
- No known defects remain.
- The development server is started and left running so the user can access the app.
- The final response includes the local URL, verification results, and any important limitations.
