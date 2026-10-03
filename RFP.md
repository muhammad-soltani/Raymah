# RFP — Raymah E-Commerce Platform

**Project:** Raymah / رایماه
**Project Type:** Reusable E-Commerce Platform
**Version:** 1.0
**Language:** Persian
**Direction:** RTL
**Initial Store:** Raymah
**Frontend:** Nuxt 4
**Database:** PostgreSQL
**Deployment:** Docker

---

# 1. Project Overview

Raymah (رایماه) is a handmade-product brand focused primarily on sewn and fabric-based products.

The goal is to build a modern, lightweight, SEO-friendly Persian e-commerce website with a complete administration panel.

The platform must not be designed as a one-off website only for Raymah.

Instead, it must be designed as a **reusable and configurable e-commerce foundation** where Raymah is the first store.

In the future, another store should be able to use the same codebase by changing branding, content, products, categories, configuration, and assets rather than rewriting the core application.

---

# 2. Brand

## Name

**رایماه**

English:

**Raymah**

## Business

Raymah creates handmade products, especially products made through sewing and fabric work.

Potential products include:

- Bags
- Backpacks
- Fabric products
- Handmade accessories
- Boxes
- Custom-made products
- Other sewn/handmade products

The brand identity should communicate:

- Handmade
- Creativity
- Care
- Attention to detail
- Warmth
- Modernity
- Quality

The official Eitaa channel currently describes Raymah around handmade products, craftsmanship, and attention to detail. It also shows examples such as zippered fabric boxes and custom backpacks.

Official Eitaa:

https://eitaa.com/Raymah

The current social-media content should be used only as business context and inspiration. The website must have its own professional UI/UX design.

---

# 3. Project Goals

The platform must:

1. Sell products online.
2. Provide a modern shopping experience.
3. Provide a complete Admin Panel.
4. Support user accounts.
5. Support OTP authentication.
6. Support online payments.
7. Support product search and filtering.
8. Support reviews with admin moderation.
9. Support blog/content management.
10. Support media/file management.
11. Provide reporting.
12. Provide an API.
13. Integrate with an SMS provider.
14. Be highly SEO-friendly.
15. Be fast and lightweight.
16. Support Light and Dark themes.
17. Be fully responsive.
18. Run through Docker.
19. Be easy to deploy.
20. Be reusable for future stores.

---

# 4. Target Audience

The primary audience is the general public and consumers who want to:

- Discover products.
- Browse categories.
- Search products.
- Compare available products.
- Purchase products online.
- Track their orders.
- Leave reviews.

The initial website language is Persian only.

The initial layout direction is RTL only.

However, the architecture should not make future multilingual support impossible.

---

# 5. Technology Requirements

## Frontend

Use:

- Nuxt 4
- Vue
- TypeScript

Nuxt should be configured to take advantage of:

- SSR
- SEO
- Server-side rendering
- Performance optimization
- Route-based code splitting
- Image optimization
- Server APIs where appropriate

## Database

Use:

**PostgreSQL**

The database should be:

- Lightweight
- Properly normalized
- Maintainable
- Efficient
- Scalable enough for the expected application

Do not introduce unnecessary database infrastructure.

Do not use Elasticsearch or another search engine unless there is a real demonstrated need.

Initially, PostgreSQL should be sufficient for product search and filtering.

## Deployment

Use:

- Docker
- Docker Compose

The application must be easy to run locally and deploy to production.

---

# 6. Architecture Principles

The architecture must be:

- Modular
- Maintainable
- Reusable
- Testable
- Secure
- Performance-oriented
- SEO-friendly
- Easy to extend

Avoid unnecessary complexity.

Avoid over-engineering.

Prefer simple solutions that satisfy the requirements.

Business logic must not be tightly coupled to UI components.

Store-specific configuration must not be hard-coded throughout the application.

---

# 7. Reusable E-Commerce Architecture

This is a critical requirement.

The platform must conceptually separate:

## Core

- Users
- Authentication
- Authorization
- Products
- Categories
- Cart
- Orders
- Payments
- Reviews
- Blog
- Media
- Reports

from:

## Store Configuration

- Store name
- Logo
- Favicon
- Colors
- Theme
- Contact information
- Social links
- Footer
- About content
- SEO defaults
- Payment configuration
- SMS configuration

Raymah should be implemented using the same configuration system.

A future store should be able to reuse the platform by changing configuration/content/assets.

---

# 8. Pages

## Public Pages

Required:

- Home
- About
- Products / Shop
- Product Detail
- Blog
- Blog Detail
- Contact
- Login
- Register
- Forgot Password
- Cart
- Checkout
- Payment Result

Additional pages may be introduced when required by the architecture.

---

# 9. User Area

The authenticated user should have:

- Dashboard
- Profile
- Orders
- Order Detail
- Addresses
- Reviews
- Account Settings
- Logout

Users must only be able to access their own private data.

---

# 10. Admin Panel

The project must contain a complete Admin Panel.

Required sections:

- Dashboard
- Products
- Categories
- Orders
- Users
- Reviews
- Blog
- Media
- Reports
- Settings
- Roles & Permissions

Admin UI should be responsive enough to be usable on tablets and smaller screens, while primarily optimized for desktop administration.

---

# 11. Authentication

The system must support:

- Registration
- Login
- Logout
- Forgot Password
- Password Reset
- OTP
- Phone number verification
- Session management
- Protected routes

OTP should be implemented behind an abstraction so the SMS provider can be changed later.

Do not tightly couple authentication logic to one specific SMS service.

OTP must have:

- Expiration
- Attempt limits
- Rate limiting
- Secure generation
- Verification
- Abuse protection

---

# 12. Authorization

Initial roles:

```text
User
Admin
```

The authorization architecture must support future roles.

Potential future roles:

```text
SuperAdmin
ProductManager
ContentManager
OrderManager
Support
```

Permissions should be designed so that the system does not require major refactoring when more roles are introduced.

---

# 13. Product Management

Admin must be able to:

- Create products
- Edit products
- Delete products
- Publish/unpublish products
- Manage stock
- Set prices
- Set discounts
- Upload images
- Select primary image
- Assign categories
- Add tags
- Add attributes
- Manage SEO information

A product should support at least:

```text
id
name
slug
shortDescription
description
price
discountPrice
stock
status
category
images
attributes
tags
seoTitle
seoDescription
createdAt
updatedAt
```

The exact schema should be designed by the developer during architecture planning.

---

# 14. Product Images

Products can contain multiple images.

The system must support:

- Main image
- Gallery images
- Image ordering
- Upload
- Delete
- Replace
- Alt text

Images should be optimized for web delivery.

Use lazy loading where appropriate.

Do not unnecessarily load full-resolution images when thumbnails are sufficient.

---

# 15. Categories

Admin must be able to:

- Create category
- Edit category
- Delete category
- Reorder category
- Publish/unpublish category
- Set category image
- Set SEO metadata

Categories should support hierarchical structure if useful.

For example:

```text
Products
├── Bags
├── Backpacks
├── Boxes
└── Accessories
```

The structure should remain flexible.

---

# 16. Search

Users must be able to search products.

Search should support:

- Product name
- Relevant product fields
- Tags where appropriate

Search must be:

- Fast
- SEO-friendly where applicable
- PostgreSQL-based initially

Avoid unnecessary external search infrastructure.

---

# 17. Filtering

Product listing must support appropriate filters.

Potential filters:

- Category
- Price
- Availability
- Attributes
- Tags

Sorting:

- Newest
- Price low to high
- Price high to low
- Popularity if implemented
- Availability

The filtering architecture should be extensible.

---

# 18. Cart

Users must be able to:

- Add product
- Remove product
- Change quantity
- See subtotal
- See total
- Continue shopping
- Proceed to checkout

The cart must correctly handle:

- Out-of-stock products
- Quantity limits
- Product price changes
- Invalid products
- Deleted/unavailable products

---

# 19. Checkout

Checkout should collect the information required to create an order.

The exact required fields should be determined during architecture planning.

Typical information:

- Customer
- Phone
- Address
- Postal information
- Order items
- Payment information

Checkout must validate data on the server.

Do not trust client-side validation alone.

---

# 20. Orders

Orders must contain:

- Customer
- Items
- Product snapshot
- Quantity
- Price snapshot
- Total
- Payment status
- Order status
- Address
- Timestamps

Product prices must be stored as part of the order snapshot so historical orders do not change when product prices change.

---

# 21. Order Status

Initial order states:

```text
Pending
Paid
Processing
Preparing
Shipped
Completed
Cancelled
Failed
```

The order status architecture should prevent invalid transitions where practical.

Admin must be able to manage order status.

Users must be able to see their order status.

---

# 22. Payment

Implement a payment abstraction.

The core order system must not depend directly on a specific payment provider.

The architecture should support an Iranian online payment gateway.

Payment credentials must be stored only in environment variables.

Payment flow should support:

```text
Create Order
    ↓
Create Payment
    ↓
Redirect to Gateway
    ↓
Gateway Callback
    ↓
Verify Payment
    ↓
Update Payment
    ↓
Update Order
    ↓
Show Result
```

Payment verification must happen server-side.

Do not trust a payment success result coming only from the client.

---

# 23. Reviews

Users can submit reviews for products.

Review fields should include:

- Product
- User
- Rating
- Text
- Status
- CreatedAt
- UpdatedAt

Statuses:

```text
Pending
Approved
Rejected
```

Admin approval is required before a review becomes publicly visible.

Admin must be able to:

- Approve
- Reject
- Delete
- View reviews

---

# 24. Blog

The platform must include a blog.

Admin can:

- Create article
- Edit article
- Delete article
- Save draft
- Publish
- Unpublish
- Add featured image
- Add category
- Add tags
- Configure SEO

Blog URLs must use SEO-friendly slugs.

---

# 25. Media Management

Admin needs a media management system.

Required capabilities:

- Upload
- Browse
- Delete
- Search if useful
- Select image
- Reuse uploaded image

Supported files should be explicitly validated.

File uploads must validate:

- MIME type
- Extension
- Size
- Actual file content where appropriate

Never trust the original filename.

---

# 26. Dashboard

Admin Dashboard should display useful business information.

At minimum:

- Total users
- Total products
- Total orders
- Revenue
- Recent orders
- Recent users
- Low-stock products
- Pending reviews
- Order status statistics

Dashboard must avoid unnecessarily expensive queries.

---

# 27. Reporting

The Admin Panel must provide reporting.

Reports should include:

- Sales
- Orders
- Revenue
- Users
- Products
- Best-selling products
- Cancelled orders
- Completed orders

Reports should support date ranges.

Example:

```text
Today
Yesterday
Last 7 Days
Last 30 Days
This Month
Custom Range
```

The exact UI should be decided during design.

---

# 28. SMS Integration

The platform must support SMS.

The SMS system must be abstracted.

For example:

```text
SmsProvider
    ├── sendOtp()
    ├── sendMessage()
    └── ...
```

A provider can be implemented later without modifying authentication/business logic.

SMS credentials must be environment-based.

---

# 29. API

The platform must expose a clean API.

Required domains:

```text
/auth
/users
/products
/categories
/cart
/orders
/payments
/reviews
/blog
/media
/reports
/settings
```

The API should be designed so that future clients can consume it.

Potential future clients:

- Mobile application
- External website
- Internal services
- Other frontend clients

API responses should have a consistent structure.

Errors should be predictable and machine-readable.

---

# 30. UI/UX

The UI must be designed from scratch.

Design direction:

- Minimal
- Modern
- Clean
- Elegant
- Lightweight
- Product-focused
- Handmade
- Creative
- Warm

The design should not look like a generic e-commerce template.

Product photography should be visually important.

Avoid excessive UI elements.

---

# 31. Design System

Create a reusable design system.

It should define:

- Colors
- Typography
- Spacing
- Radius
- Shadows
- Buttons
- Inputs
- Selects
- Cards
- Product cards
- Tables
- Modals
- Dialogs
- Toasts
- Alerts
- Loading states
- Empty states
- Error states

The system must work in both Light and Dark modes.

---

# 32. Theme

Support:

```text
Light
Dark
```

The user should be able to change the theme.

Theme preference should persist.

Do not hard-code colors throughout components.

Use centralized design tokens / CSS variables / theme configuration.

---

# 33. Branding Configuration

The following must be configurable:

```text
store.name
store.nameEn
store.logo
store.favicon

theme.primaryColor
theme.secondaryColor
theme.accentColor

store.phone
store.email
store.address

social.eitaa
social.instagram
social.telegram
social.website

seo.defaultTitle
seo.defaultDescription
```

Not every field must necessarily exist in the initial UI, but the architecture should support this configuration model.

---

# 34. SEO

SEO is a **high-priority requirement**.

The website must be designed for search engine indexing from the beginning.

Required:

- SSR
- Semantic HTML
- Unique page titles
- Meta descriptions
- Canonical URLs
- Open Graph
- Social metadata
- Sitemap
- Robots.txt
- Structured data
- Schema.org
- Product Schema
- Article Schema
- Breadcrumb Schema
- SEO-friendly slugs
- Image alt attributes
- Proper heading hierarchy
- Index/noindex control

Products must be indexable.

Categories must be indexable.

Blog articles must be indexable.

---

# 35. SEO URL Structure

Prefer clean URLs.

Examples:

```text
/
 /products
 /products/bags
 /products/my-product
 /blog
 /blog/my-article
 /about
 /contact
```

Avoid unnecessary query parameters when they are not required.

Filtering URLs must be designed carefully to avoid duplicate-content problems.

---

# 36. Performance

Performance is a major requirement.

Prioritize:

- Small JavaScript bundles
- SSR
- Lazy loading
- Image optimization
- Responsive images
- Code splitting
- Efficient database queries
- Pagination
- Caching where useful
- Minimal dependencies

Avoid unnecessary client-side JavaScript.

The application should aim for strong Core Web Vitals.

---

# 37. Security

Implement appropriate security controls.

Required considerations:

- Password hashing
- Secure sessions
- Authorization
- Input validation
- Server-side validation
- Rate limiting
- OTP abuse prevention
- XSS protection
- SQL injection prevention
- CSRF protection where applicable
- Secure headers
- File upload security
- Secret management

Secrets must never be committed to Git.

---

# 38. Environment Configuration

Use environment variables for:

```text
DATABASE_URL
AUTH_SECRET
SMS credentials
PAYMENT credentials
STORAGE credentials
APP_URL
API_URL
```

Do not commit `.env` files containing secrets.

Provide:

```text
.env.example
```

---

# 39. Docker

Provide:

- Dockerfile
- docker-compose.yml
- Development configuration
- Production configuration where appropriate
- PostgreSQL container
- Application container

The project should be runnable with a simple Docker Compose workflow.

Example goal:

```bash
docker compose up -d
```

---

# 40. Database

PostgreSQL should be used as the primary database.

Expected entities include at least:

```text
User
Role
Permission
Product
Category
ProductImage
ProductAttribute
Cart
CartItem
Order
OrderItem
Payment
Review
BlogPost
BlogCategory
Media
Setting
```

The exact schema is not predetermined.

The developer must propose the final schema during Phase 0.

Database migrations must be used.

---

# 41. Data Integrity

Important business rules must be enforced server-side.

Examples:

- Product cannot be ordered beyond available stock.
- Order prices must be snapshotted.
- Payment cannot be considered successful without server verification.
- User cannot access another user's order.
- Review must belong to an existing product.
- Admin-only operations must require authorization.
- Deleted/unpublished products must be handled safely.

---

# 42. Error Handling

The application must have consistent error handling.

Include:

- User-friendly errors
- Server-side logging
- API error format
- Validation errors
- Authentication errors
- Authorization errors
- Not found
- Payment failures
- Upload failures

Do not expose internal stack traces to users.

---

# 43. Loading and Empty States

Every major asynchronous page must handle:

- Loading
- Empty
- Error
- Success

Examples:

- No products
- No orders
- No reviews
- No blog posts
- Search returned nothing

Do not leave blank screens.

---

# 44. Responsive Design

The website must work properly on:

- Mobile
- Tablet
- Laptop
- Desktop
- Large screens

Mobile should be treated as a first-class experience.

Do not simply shrink desktop components.

---

# 45. Accessibility

Implement reasonable accessibility practices:

- Semantic HTML
- Keyboard navigation
- Accessible labels
- Focus states
- Color contrast
- Alt text
- Proper form error messages
- Accessible dialogs

RTL must be handled correctly.

---

# 46. Reusability

Components should be reusable.

Examples:

```text
ProductCard
ProductGallery
ProductPrice
ProductFilters
SearchBox
Pagination
Modal
Button
Input
Select
DataTable
EmptyState
LoadingState
```

Avoid duplicating UI code.

---

# 47. Admin UX

Admin Panel should prioritize productivity.

Use:

- Sidebar navigation
- Clear sections
- Tables
- Filters
- Search
- Pagination
- Bulk actions where useful
- Confirmation dialogs
- Form validation
- Toast notifications

Admin should be able to manage the store without touching the database directly.

---

# 48. Raymah Initial Configuration

Initial configuration should use:

```text
Store Name:
رایماه

English Name:
Raymah

Language:
fa-IR

Direction:
RTL

Theme:
Light + Dark

Business:
Handmade / Sewing / Fabric Products

Eitaa:
https://eitaa.com/Raymah
```

The final visual colors, logo treatment, typography, and exact UI design should be determined during the design phase.

Do not assume that the existing social-media colors must become the website colors.

---

# 49. Development Method

The project must be implemented incrementally.

## Phase 0 — Discovery

Before significant implementation:

1. Analyze this RFP.
2. Identify ambiguities.
3. Identify missing decisions.
4. Propose architecture.
5. Propose folder structure.
6. Propose database schema.
7. Propose API structure.
8. Propose authentication architecture.
9. Propose authorization architecture.
10. Propose payment abstraction.
11. Propose SMS abstraction.
12. Propose SEO architecture.
13. Propose design system.
14. Propose Docker architecture.
15. Propose implementation phases.

Do not implement the whole project yet.

Ask only questions that materially affect architecture or business logic.

---

# 50. Phase 1 — Foundation

Implement:

- Nuxt 4
- TypeScript
- Project structure
- PostgreSQL
- Database layer
- Migrations
- Docker
- Environment configuration
- Base layout
- RTL
- Theme system
- Design system foundation

---

# 51. Phase 2 — Authentication

Implement:

- Register
- Login
- Logout
- OTP
- Password reset
- Session
- User profile
- Role system
- Authorization

---

# 52. Phase 3 — Catalog

Implement:

- Products
- Categories
- Product detail
- Product images
- Media management
- Search
- Filtering
- Sorting
- Admin product management

---

# 53. Phase 4 — Commerce

Implement:

- Cart
- Checkout
- Orders
- Payment abstraction
- Payment integration
- Payment callback
- Payment verification
- Order management
- User order history

---

# 54. Phase 5 — Content

Implement:

- Blog
- Blog categories
- Reviews
- Review moderation
- About
- Contact

---

# 55. Phase 6 — Administration

Implement:

- Dashboard
- Reports
- Users
- Products
- Orders
- Reviews
- Blog
- Media
- Settings
- Roles & permissions

---

# 56. Phase 7 — SEO & Performance

Implement and verify:

- Metadata
- Sitemap
- Robots
- Structured data
- Canonicals
- Image optimization
- Performance
- Core Web Vitals considerations
- Crawlability

---

# 57. Phase 8 — Production

Finalize:

- Security
- Error handling
- Logging
- Docker
- Production configuration
- Environment documentation
- Database migrations
- Backup considerations
- Deployment documentation
- Testing
- Final QA

---

# 58. Testing

The project should include appropriate tests.

At minimum, critical business logic should be testable.

Important areas:

- Authentication
- Authorization
- Product operations
- Cart
- Order creation
- Stock validation
- Payment verification
- Review moderation
- Admin permissions

Do not claim a feature is complete if it has not been tested.

---

# 59. Documentation

The repository should contain useful documentation.

At minimum:

```text
README.md
.env.example
Docker documentation
Development setup
Production setup
Database setup
Migration instructions
API documentation
Architecture documentation
```

---

# 60. Code Quality Rules

Follow these rules:

- Use TypeScript.
- Avoid `any` unless genuinely necessary.
- Keep components small.
- Keep business logic out of UI components.
- Avoid unnecessary abstractions.
- Avoid unnecessary dependencies.
- Use clear naming.
- Use consistent error handling.
- Validate data on the server.
- Do not trust client input.
- Do not hard-code secrets.
- Do not hard-code Raymah branding into core logic.
- Do not duplicate code unnecessarily.
- Prefer maintainability over cleverness.

---

# 61. Important Architectural Requirement

The project should be considered a **platform**, not merely a website.

The architecture should make this possible:

```text
E-Commerce Core
       │
       ├── Raymah Store
       │
       ├── Future Store A
       │
       ├── Future Store B
       │
       └── Future Store C
```

Each store can have:

```text
Brand
Logo
Colors
Products
Categories
Content
SEO
Social Links
Settings
```

while sharing the same core application.

---

# 62. Acceptance Criteria

The first production-ready version should allow:

### Customer

- Register
- Login
- OTP verification
- Browse products
- Search
- Filter
- View product
- Add to cart
- Checkout
- Pay
- View orders
- View order details
- Manage profile
- Manage addresses
- Submit reviews

### Admin

- Login
- View dashboard
- Manage products
- Manage categories
- Upload images
- Manage orders
- Manage users
- Moderate reviews
- Manage blog
- Manage media
- View reports
- Manage settings
- Manage branding

### Platform

- RTL
- Persian
- Light/Dark
- Responsive
- SEO-friendly
- SSR
- Docker
- PostgreSQL
- API
- SMS abstraction
- Payment abstraction
- Reusable branding configuration

---

# 63. Final Development Rule

Do not start by implementing every feature.

Start with **Phase 0 — Discovery**.

First provide:

1. Architecture
2. Folder structure
3. Database ERD/schema proposal
4. API structure
5. Authentication design
6. Authorization design
7. Payment architecture
8. SMS architecture
9. SEO architecture
10. UI/UX architecture
11. Docker architecture
12. Implementation roadmap
13. Important questions

Then wait for approval.

The goal is to build a **clean, lightweight, reusable, production-ready Persian e-commerce platform**, with Raymah as its first store.
