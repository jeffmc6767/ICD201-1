import random
#1 

# month = ["January", "Feburary", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

# number = int(input("Please enter a number from 1-12"))

# print(month[number-1])

#2
# numbers = []
# for x in range(5):
#     number = int(input("Please enter a number"))
#     numbers.append(number)
#     numbers.sort()

# print(numbers)

#3

# word1 = input("Enter the first word: ")
# word2 = input("Enter the second word: ")

# list1 = list(word1)
# list2 = list(word2)

# if len(list1) > len(list2):
#     print("The first list is longer than the second one.")
# else:
#     print("The first list is shorter or equal in length to the second list.")

#4

# lists = []
# for x in range(10):
#     number = random.randint(1,100)
#     lists.append(number)
#     lists.sort(reverse=True)
# print(lists)

#5


# numbers = []

# for x in range(10):
#     number = random.randint(1, 100)
#     numbers.append(number)

# print(numbers)
# even_numbers = [num for num in numbers if num % 2 == 0]
# print(even_numbers)

#6



import random

numbers = random.sample(range(1, 50), 6)
print(numbers)
