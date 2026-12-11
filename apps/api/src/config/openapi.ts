export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Event Ticket Booking System API',
    version: '1.0.0',
    description:
      'REST API for authentication, event management, search, atomic ticket booking, and cancellation.',
  },
  servers: [{ url: '/api', description: 'API base path' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
              details: { type: 'object' },
            },
          },
        },
      },
      RegisterRequest: {
        type: 'object',
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string', example: 'Alice Johnson' },
          email: { type: 'string', format: 'email', example: 'alice@example.com' },
          password: { type: 'string', example: 'Password123' },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'alice@example.com' },
          password: { type: 'string', example: 'Password123' },
        },
      },
      CreateEventRequest: {
        type: 'object',
        required: ['eventCode', 'name', 'venue', 'category', 'startDateTime', 'ticketPrice', 'totalSeats'],
        properties: {
          eventCode: { type: 'string', example: 'CONC-HYD-2027-01' },
          name: { type: 'string', example: 'Symphony Under the Stars' },
          description: { type: 'string', example: 'Open-air orchestral night.' },
          venue: { type: 'string', example: 'Gachibowli Stadium, Hyderabad' },
          category: { type: 'string', enum: ['concert', 'conference', 'sports', 'theatre'] },
          startDateTime: { type: 'string', format: 'date-time', example: '2027-05-15T18:30:00.000Z' },
          ticketPrice: { type: 'number', minimum: 0, example: 1499 },
          totalSeats: { type: 'integer', minimum: 1, example: 200 },
        },
      },
      BookTicketsRequest: {
        type: 'object',
        required: ['tickets'],
        properties: {
          tickets: { type: 'integer', minimum: 1, maximum: 100, example: 2 },
        },
      },
      AddSeatsRequest: {
        type: 'object',
        required: ['seats'],
        properties: {
          seats: { type: 'integer', minimum: 1, example: 50 },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'Health check',
        tags: ['System'],
        responses: {
          '200': { description: 'Service and database healthy' },
          '503': { description: 'Database unavailable' },
        },
      },
    },
    '/auth/register': {
      post: {
        summary: 'Register a new USER account',
        tags: ['Auth'],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/RegisterRequest' } } },
        },
        responses: {
          '201': { description: 'User registered and JWT issued' },
          '400': { description: 'Validation error' },
          '409': { description: 'Email already exists' },
          '429': { description: 'Rate limit exceeded' },
        },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Authenticate and receive JWT',
        tags: ['Auth'],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } } },
        },
        responses: {
          '200': { description: 'Authenticated' },
          '401': { description: 'Invalid credentials' },
          '429': { description: 'Rate limit exceeded' },
        },
      },
    },
    '/events': {
      get: {
        summary: 'List upcoming events (public)',
        tags: ['Events'],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 12 } },
        ],
        responses: { '200': { description: 'Paginated upcoming events' } },
      },
      post: {
        summary: 'Create a new event (ADMIN only)',
        tags: ['Events'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateEventRequest' } } },
        },
        responses: {
          '201': { description: 'Event created' },
          '400': { description: 'Validation error' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Forbidden (ADMIN required)' },
          '409': { description: 'Duplicate eventCode' },
        },
      },
    },
    '/events/search': {
      get: {
        summary: 'Search upcoming events with combined filters (public)',
        tags: ['Events'],
        parameters: [
          { name: 'name', in: 'query', schema: { type: 'string' } },
          { name: 'venue', in: 'query', schema: { type: 'string' } },
          { name: 'category', in: 'query', schema: { type: 'string', enum: ['concert', 'conference', 'sports', 'theatre'] } },
          { name: 'startDate', in: 'query', schema: { type: 'string' } },
          { name: 'endDate', in: 'query', schema: { type: 'string' } },
          { name: 'minPrice', in: 'query', schema: { type: 'number' } },
          { name: 'maxPrice', in: 'query', schema: { type: 'number' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 12 } },
        ],
        responses: {
          '200': { description: 'Filtered upcoming events' },
          '400': { description: 'Invalid query parameters' },
        },
      },
    },
    '/events/{id}': {
      put: {
        summary: 'Update an event (ADMIN only)',
        tags: ['Events'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Event updated' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Event not found' },
          '409': { description: 'Duplicate eventCode or capacity below booked seats' },
        },
      },
      delete: {
        summary: 'Delete an event without bookings (ADMIN only)',
        tags: ['Events'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Event deleted' },
          '404': { description: 'Event not found' },
          '409': { description: 'Event has existing bookings' },
        },
      },
    },
    '/events/{id}/add-seats': {
      post: {
        summary: 'Atomically add seats to an event (ADMIN only)',
        tags: ['Events'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/AddSeatsRequest' } } },
        },
        responses: {
          '200': { description: 'Seats added' },
          '400': { description: 'Invalid seat count' },
          '404': { description: 'Event not found' },
        },
      },
    },
    '/events/{id}/book': {
      post: {
        summary: 'Atomically book tickets for an upcoming event',
        tags: ['Bookings'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/BookTicketsRequest' } } },
        },
        responses: {
          '201': { description: 'Booking confirmed' },
          '400': { description: 'Invalid ticket count or event ID' },
          '401': { description: 'Unauthenticated' },
          '404': { description: 'Event not found' },
          '409': { description: 'Sold out, insufficient seats, or event already started' },
        },
      },
    },
    '/bookings/me': {
      get: {
        summary: 'List authenticated user bookings',
        tags: ['Bookings'],
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'User booking history' },
          '401': { description: 'Unauthenticated' },
        },
      },
    },
    '/bookings/{id}/cancel': {
      post: {
        summary: 'Cancel own confirmed booking before event start',
        tags: ['Bookings'],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Booking cancelled and seats restored' },
          '401': { description: 'Unauthenticated' },
          '403': { description: 'Not booking owner' },
          '404': { description: 'Booking not found' },
          '409': { description: 'Already cancelled or event already started' },
        },
      },
    },
  },
};
