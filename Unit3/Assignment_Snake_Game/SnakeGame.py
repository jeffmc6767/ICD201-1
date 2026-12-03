#########################################
# File Name: SnakeTemplate.py
# Description: This program is a template for Snake Game.
#              It demonstrates how to move and lengthen the snake.
# Author: ICS2O
# Date: 05/05/2023
#########################################
from random import randint
import pygame
pygame.init()
WIDTH = 800
HEIGHT= 600
gameWindow=pygame.display.set_mode((WIDTH,HEIGHT))

TOP    = 0
BOTTOM = HEIGHT
MIDDLE = WIDTH//2
WHITE  = (255,255,255)
BLACK  = (  0,  0,  0)
OUTLINE=0

#---------------------------------------#
# functions                             #
#---------------------------------------#
def redrawGameWindow():
    gameWindow.fill(BLACK)
    for i in range(len(segX)):
        segmentCLR = (randint(0,255),randint(0,255),randint(0,255)) 
        pygame.draw.circle(gameWindow, segmentCLR, (segX[i], segY[i]), SEGMENT_R, OUTLINE)
    pygame.display.update() 

#---------------------------------------#
# main program                          #
#---------------------------------------#
# snake's properties
SEGMENT_R = 10
HSTEP = 20
VSTEP = 20
stepX = 0
stepY = -VSTEP                          # (-) because initially the snake moves upwards
segX = []
segY = []
for i in range(4):                      # add coordinates for the head and 3 segments
    segX.append(MIDDLE)
    segY.append(BOTTOM + i*VSTEP)
#---------------------------------------#
print("Use the arrows and the space bar.")
print("Hit ESC to end the program.")
clock = pygame.time.Clock()
FPS = 30    
inPlay = True
while inPlay:
    redrawGameWindow()
    clock.tick(FPS)

    # move the segments
    lastIndex = len(segX)-1
    for i in range(lastIndex,0,-1):     # starting from the tail, and going backwards:
        segX[i]=segX[i-1]               # every segment takes the coordinates
        segY[i]=segY[i-1]               # of the previous one
    # move the head
    segX[0] = segX[0] + stepX
    segY[0] = segY[0] + stepY

    keys = pygame.key.get_pressed()
    if keys[pygame.K_ESCAPE]:
        inPlay = False
    if keys[pygame.K_LEFT]:
        stepX = -HSTEP
        stepY = 0
    if keys[pygame.K_RIGHT]:
        stepX = HSTEP
        stepY = 0
    if keys[pygame.K_UP]:
        stepX = 0
        stepY = -VSTEP
    if keys[pygame.K_DOWN]:
        stepX = 0
        stepY = VSTEP
    if keys[pygame.K_SPACE]:            # if space bar is pressed, add a segment:
        segX.append(segX[-1])           # assign it the same x and y coordinates
        segY.append(segY[-1])           # as those of the last segment (at index -1)
    pygame.event.clear()
#---------------------------------------#    
pygame.quit()