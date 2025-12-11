# Contributing to Chakshi Legal AI

Thank you for your interest in contributing to Chakshi Legal AI! This document provides guidelines for contributing to the project.

## Development Setup

1. Fork the repository
2. Clone your fork: `git clone <your-fork-url>`
3. Create a feature branch: `git checkout -b feature/your-feature-name`
4. Follow the installation instructions in README.md

## Code Style

### Backend (Node.js)
- Use ES6+ syntax with modules
- Follow Airbnb JavaScript Style Guide
- Use meaningful variable names
- Add comments for complex logic
- Write JSDoc comments for functions

### Frontend (React)
- Use functional components with hooks
- Follow React best practices
- Use Tailwind CSS for styling
- Keep components small and focused
- Props destructuring preferred

## Commit Guidelines

Follow conventional commits format:

```
<type>(<scope>): <subject>

<body>

<footer>
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting)
- `refactor`: Code refactoring
- `test`: Adding tests
- `chore`: Build process or auxiliary tool changes

**Examples:**
```
feat(rag): add multi-layer verification system
fix(auth): resolve JWT token expiration issue
docs(readme): update installation instructions
```

## Pull Request Process

1. Update README.md with details of changes if needed
2. Update CHANGELOG.md with your changes
3. Ensure all tests pass: `npm test`
4. Ensure code is linted: `npm run lint`
5. Create a pull request with a clear description
6. Wait for code review and address feedback

## Testing

- Write unit tests for new features
- Ensure all tests pass before submitting PR
- Test with different legal document types
- Verify cost tracking is accurate

## Documentation

- Update API documentation for new endpoints
- Add JSDoc comments to new functions
- Update README if adding new features
- Include usage examples

## Questions?

Feel free to open an issue for:
- Feature requests
- Bug reports
- Documentation improvements
- General questions

## Code of Conduct

- Be respectful and inclusive
- Welcome newcomers
- Focus on constructive feedback
- Help others learn

Thank you for contributing! 🎉
