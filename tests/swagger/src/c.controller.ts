import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, Redirect, Res } from '@nestjs/common';
import { ApiOkResponse, ApiNotFoundResponse, ApiOperation, ApiParam, ApiQuery, ApiResponse } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { Color, Mode, Point, Shape } from './lib';
import { ADto } from './a.dto';
import { Svc } from './svc';

@Controller('c')
export class CController {
  constructor(private readonly svc: Svc) {}
  @Get() a(): string { return ''; }
  @Get() b(): Promise<Point> { return this.svc.ap(); }
  @Get() c(): Observable<Point[]> { return this.svc.o(); }
  @Post() d(@Body() dto: ADto): ADto { return dto; }
  @Post() @HttpCode(204) e(): void {}
  @Delete(':id') @HttpCode(HttpStatus.ACCEPTED) f(@Param('id') id: string): Promise<void> { return null; }
  @Get() @Redirect('/x') g() { return { url: '/y' }; }
  @Get() @Redirect('/x', 301) h(): void {}
  @Get() i() { return this.svc.p(); }
  @Get() async j() { return await this.svc.ap(); }
  @Get() async k() { return this.svc.aps(); }
  @Get() l() { return this.svc.s(); }
  @Get() m() { return this.svc.o(); }
  @Get() n() { return this.svc.sh(); }
  @Get() o() { return this.svc.c(); }
  @Get() p() { return this.svc.v(); }
  @Get() q() { return this.svc.lit(); }
  @Get() r() { return this.svc.m(); }
  @Get() s() { return this.svc.mp(); }
  @Get() t() { return this.svc.n; }
  @Get() u(@Body() dto: ADto) { return dto; }
  @Get() v(@Body() dto: ADto) { return dto.points; }
  @Get() w() { return { a: 1 }; }
  @Get() x() { return true; }
  @Get() y() { return [1, 2]; }
  @Get() z() { const p = new Point(); p.x = 1; return p; }
  @Get() aa(): Promise<Color> { return null; }
  @Get() ab(): Record<string, number> { return {}; }
  @Get() ac(): { a: string } { return null; }
  @Get() ad(): Shape[] { return []; }
  @Get() ae(): Date { return null; }
  @Get() af(): any { return null; }
  @Get() ag(): Promise<boolean> { return null; }
  @Get() ah(): Promise<Point | null> { return null; }
  @Get() ai(): Promise<Point | string> { return null; }
  @Get() aj(@Res() res) { res.send('x'); }
  @Get() al() { if (this.svc) return 'a'; return 'b'; }
  @Get() am() { return this.svc.n > 3 ? new Point() : null; }
  @Get() an() { return `x${1}`; }
  @Get() @ApiOkResponse({ type: Point }) ao(): Point { return null; }
  @Get() @ApiNotFoundResponse() ap(): Point { return null; }
  @Get() @ApiResponse({ status: 200, type: Point }) aq(): Point { return null; }
  @Get() @ApiResponse({ status: 404 }) ar(): Point { return null; }
  @Get() @ApiResponse({ status: HttpStatus.CREATED }) as1(): Point { return null; }
  /** What it does */
  @Get() at(): string { return ''; }
  /**
   * What it does
   * @remarks More about it
   * @throws {404} Not there
   * @throws {500} Broken
   * @deprecated
   */
  @Get() au(): string { return ''; }
  /** Mine */
  @Get() @ApiOperation({ summary: 'Theirs' }) av(): string { return ''; }
  /** Mine */
  @Get() @ApiOperation({ description: 'Theirs' }) aw(): string { return ''; }
  /**
   * Mine
   * @param id the id
   * @param q - the query
   */
  @Get(':id') ax(@Param('id') id: string, @Query('q') q?: string, @Query('n') n = 5, @Param('mode') mode?: Mode): string { return ''; }
  @Get(':id') @ApiParam({ name: 'id' }) @ApiQuery({ name: 'q' }) ay(@Param('id') id: Mode, @Query('q') q?: string, @Query('r') r?: string): string { return ''; }
  helper(): string { return ''; }
}
