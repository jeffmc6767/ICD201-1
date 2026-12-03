#########################################
# File Name: SnakeGame.py
# Description: Snake game with parameters
# Author: ICS2O (Modified)
# Date: 2026
#########################################
from random import randint
import pygame
pygame.init()
pygame.font.init()

WIDTH = 800
HEIGHT = 600
gameWindow = pygame.display.set_mode((WIDTH, HEIGHT))

WHITE = (255, 255, 255)
BLACK = (0, 0, 0)
RED = (255, 0, 0)
GREEN = (0, 255, 0)
BLUE = (0, 0, 255)
OUTLINE = 0

font = pygame.font.SysFont(None, 36)

# ---------------------------------------#
# functions                             #
# ---------------------------------------#
def redrawGameWindow(score):
    gameWindow.fill(BLACK)
    
    # Draw apple
    pygame.draw.circle(gameWindow, RED, (appleX, appleY), SEGMENT_R, OUTLINE)
    
    # Draw snake segments
    for i in range(len(segX)):
        if i == 0:
            segmentCLR = GREEN  # Head color
        else:
            segmentCLR = BLUE   # Body color
            
        pygame.draw.circle(gameWindow, segmentCLR, (segX[i], segY[i]), SEGMENT_R, OUTLINE)
        
    scoreText = font.render(f"Score: {score}", True, WHITE)
    gameWindow.blit(scoreText, (10, 10))
    
    pygame.display.update()

# ---------------------------------------#
# main program                          #
# ---------------------------------------#
SEGMENT_R = 10
HSTEP = 20
VSTEP = 20
stepX = 0
stepY = -VSTEP  
segX = []
segY = []
for i in range(4):                      
    segX.append(WIDTH // 2)
    segY.append(HEIGHT // 2 + i * VSTEP)

appleX = randint(0, (WIDTH // HSTEP) - 1) * HSTEP
appleY = randint(0, (HEIGHT // VSTEP) - 1) * VSTEP

score = 0
clock = pygame.time.Clock()
FPS = 15    
inPlay = True

while inPlay:
    redrawGameWindow(score)
    clock.tick(FPS)

    keys = pygame.key.get_pressed()
    if keys[pygame.K_ESCAPE]:
        inPlay = False
    if keys[pygame.K_LEFT] and stepX == 0:
        stepX = -HSTEP
        stepY = 0
    if keys[pygame.K_RIGHT] and stepX == 0:
        stepX = HSTEP
        stepY = 0
    if keys[pygame.K_UP] and stepY == 0:
        stepX = 0
        stepY = -VSTEP
    if keys[pygame.K_DOWN] and stepY == 0:
        stepX = 0
        stepY = VSTEP

    lastIndex = len(segX) - 1
    for i in range(lastIndex, 0, -1):     
        segX[i] = segX[i - 1]               
        segY[i] = segY[i - 1]               
    
    segX[0] = segX[0] + stepX
    segY[0] = segY[0] + stepY

    if segX[0] < 0 or segX[0] >= WIDTH or segY[0] < 0 or segY[0] >= HEIGHT:
        inPlay = False

    for i in range(1, len(segX)):
        if segX[0] == segX[i] and segY[0] == segY[i]:
            inPlay = False

    if segX[0] == appleX and segY[0] == appleY:
        score += 1
        segX.append(segX[-1])
        segY.append(segY[-1])
        appleX = randint(0, (WIDTH // HSTEP) - 1) * HSTEP
        appleY = randint(0, (HEIGHT // VSTEP) - 1) * VSTEP

    pygame.event.clear()

pygame.quit()
print(f"Game Over! Final Score: {score}")
