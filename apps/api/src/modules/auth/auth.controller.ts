import {
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';
import { AuthService } from './auth.service';
import { PhoneSignInService } from './phone-sign-in.service';

class RegisterBuyerDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsOptional()
  @IsString()
  name?: string;
}

class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  password!: string;
}

class PhoneLoginDto {
  @IsString()
  phone!: string;

  @IsString()
  @MinLength(1)
  password!: string;
}

class PhoneCodeRequestDto {
  @IsString()
  phone!: string;
}

class PhoneCodeVerifyDto {
  @IsString()
  challengeId!: string;

  @IsString()
  code!: string;
}

class ForgotPasswordDto {
  @IsEmail()
  email!: string;
}

class ResetPasswordDto {
  @IsString()
  token!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly phoneSignIn: PhoneSignInService,
  ) {}

  @Post('register')
  registerBuyer(@Body() body: RegisterBuyerDto) {
    return this.auth.registerBuyer(body);
  }

  @Post('login')
  login(@Body() body: LoginDto) {
    return this.auth.login(body);
  }

  @Post('login/phone')
  loginWithPhone(@Body() body: PhoneLoginDto) {
    return this.auth.loginWithPhone(body);
  }

  /** Text a sign-in code to a mobile number. Says nothing about accounts. */
  @Post('phone/request')
  requestPhoneCode(@Body() body: PhoneCodeRequestDto, @Req() request: Request) {
    const agent = request.headers['user-agent'];
    return this.phoneSignIn.request(
      body.phone,
      request.ip,
      Array.isArray(agent) ? agent[0] : agent,
    );
  }

  /** Match the code and sign in to the buyer account for that number. */
  @Post('phone/verify')
  verifyPhoneCode(@Body() body: PhoneCodeVerifyDto) {
    return this.phoneSignIn.verify(body.challengeId, body.code);
  }

  @Get('me')
  me(@Headers('authorization') authorization?: string) {
    const token = authorization?.replace(/^Bearer\s+/i, '').trim();
    if (!token) return { user: null };
    return this.auth.me(token).then((user) => ({ user }));
  }

  @Get('verify-email')
  verifyEmail(@Query('token') token: string) {
    return this.auth.verifyEmail(token);
  }

  @Post('forgot-password')
  forgotPassword(@Body() body: ForgotPasswordDto) {
    return this.auth.forgotPassword(body.email);
  }

  @Post('reset-password')
  resetPassword(@Body() body: ResetPasswordDto) {
    return this.auth.resetPassword(body.token, body.newPassword);
  }
}
