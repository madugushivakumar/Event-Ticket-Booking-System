import type { NextFunction, Request, Response } from 'express';
import type { AuthService } from './auth.service.js';
import type { LoginInput, RegisterInput } from './auth.schema.js';

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.register(req.body as RegisterInput);
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.login(req.body as LoginInput);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };
}
